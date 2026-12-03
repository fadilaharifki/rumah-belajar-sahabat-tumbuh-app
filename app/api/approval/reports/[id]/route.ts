import { after } from 'next/server';
import { sql } from 'drizzle-orm';
import { apiError, apiSuccess } from '@/lib/api-response';
import { getDatabase } from '@/lib/database';
import { dispatchReportDelivery, normalizeReportPhone, reserveReportDelivery } from '@/lib/report-delivery';
import { runReportDraftsSafely } from '@/lib/learning-report-drafts';
import { isId } from '../../../attendance/group';
import { runSession } from '../../../attendance/shared';

export const maxDuration = 60;

type Context = { params: Promise<{ id: string }> };
type Draft = {
  id: string; state: string; draft_error: string | null; final_text: string | null;
  ai_draft_text: string | null; updated_at: string; parent_id: string | null;
  parent_name: string | null; parent_phone: string | null;
  consent_phone: string | null; can_confirm_recipient: boolean; actor_id: string;
  deliveries: { id: string; status: string; error_code: string | null; created_at: string }[];
  delivery_mode: string;

};

async function withDraft(context: Context, action: (draft: Draft, tx: Tx) => Promise<Response>, lock = false) {
  const { id } = await context.params;
  if (!isId(id)) return apiError('VALIDATION_ERROR', 'Invalid evaluation ID.');
  const response = await runSession((_, userId) => getDatabase().transaction(async (tx) => {
    const [journal] = await tx.execute<{ id: string }>(sql`
      select j.id from public.learning_sessions j
      join public.teachers t on t.id = j.teacher_id
      join public.users u on u.auth_user_id = ${userId} and u.status = 'Aktif'
      where j.id = ${id} and j.kind = 'journal'
        and (u.category = 'Pemilik' or u.role_id = '11111111-1111-1111-1111-000000000001'
          or (t.supervisor_id in (u.id, u.auth_user_id)
            and (t.user_id is null or t.user_id not in (u.id, u.auth_user_id))
            and exists (select 1 from public.role_permissions p where p.role_id = u.role_id and p.permission_key = 'attendance:approve')))
      ${lock ? sql`for update of j` : sql.empty()}
    `);
    if (!journal) return apiError('NOT_FOUND', 'Evaluation not found.');

    const [draft] = await tx.execute<Draft>(sql`
      select r.id, r.draft_state as state, r.draft_error, r.final_text, r.ai_draft_text,
        r.updated_at::text, p.id as parent_id, p.name as parent_name, p.phone as parent_phone,
        r.delivery_mode, c.phone as consent_phone, u.id as actor_id,
        (u.category = 'Pemilik' or u.role_id = '11111111-1111-1111-1111-000000000001'
          or exists (select 1 from public.role_permissions rp where rp.role_id = u.role_id and rp.permission_key = 'parents:update')) as can_confirm_recipient,
        coalesce((select jsonb_agg(to_jsonb(history) order by history.created_at desc) from (
          select d.id, d.created_at,
            case when d.status = 'sending' and d.updated_at < now() - interval '2 minutes' then 'unconfirmed' else d.error_code end as error_code,
            case when d.status = 'sending' and d.updated_at < now() - interval '2 minutes' then 'unknown' else d.status end as status
          from public.learning_report_deliveries d where d.report_id = r.id
          order by d.created_at desc limit 10
        ) history), '[]'::jsonb) as deliveries
      from public.learning_reports r join public.learning_sessions j on j.id = r.session_log_id
      join public.students s on s.id = j.student_id left join public.parents p on p.id = s.parent_id
      left join public.learning_report_whatsapp_consents c on c.parent_id = p.id
      join public.users u on u.auth_user_id = ${userId} and u.status = 'Aktif'
      where j.id = ${id} and j.approval_status = 'Valid' and r.status = 'draft'
        and r.draft_state <> 'stale' and r.source_fingerprint = public.learning_report_source(j)
      order by r.version desc limit 1 ${lock ? sql`for update of r` : sql.empty()}
    `);
    if (!draft) return lock ? apiError('NOT_FOUND', 'No approved draft is available.') : apiSuccess(null);
    return action(draft, tx);
  }));
  response.headers.set('Cache-Control', 'private, no-store');
  return response;
}

type Tx = Parameters<Parameters<ReturnType<typeof getDatabase>['transaction']>[0]>[0];

export function GET(_request: Request, context: Context) {
  return withDraft(context, async (draft) => {
    if (draft.state === 'queued' || draft.state === 'running') {
      const { id } = await context.params;
      after(() => runReportDraftsSafely(id));
    }
    const phone = normalizeReportPhone(draft.parent_phone);
    return apiSuccess({
      id: draft.id, state: draft.state, draft_error: draft.draft_error, final_text: draft.final_text,
      ai_draft_text: draft.ai_draft_text, updated_at: draft.updated_at, parent_id: draft.parent_id,
      parent_name: draft.parent_name, parent_phone: draft.parent_phone, delivery_mode: draft.delivery_mode,
      deliveries: draft.deliveries, can_confirm_recipient: draft.can_confirm_recipient,
      recipient_confirmed: Boolean(phone && phone === draft.consent_phone),
    });
  });
}

export async function PATCH(request: Request, context: Context) {
  const site = request.headers.get('sec-fetch-site');
  if ((site && site !== 'same-origin') || request.headers.get('content-type')?.split(';')[0] !== 'application/json') {
    return apiError('VALIDATION_ERROR', 'Send a same-origin JSON request.');
  }
  const input = await request.json().catch(() => null);
  if (!input || !['edit', 'generate', 'send', 'consent'].includes(input.action)) return apiError('VALIDATION_ERROR', 'Invalid draft action.');

  let dispatchId: string | null = null;
  const response = await withDraft(context, async (draft, tx) => {
    if (input.draftId !== draft.id || input.updatedAt !== draft.updated_at ||
        input.parentId !== draft.parent_id || input.parentPhone !== draft.parent_phone) {
      return apiError('CONFLICT', 'The draft or recipient changed. Review the latest details.');
    }
    const phone = normalizeReportPhone(draft.parent_phone);
    if (input.action === 'consent') {
      if (!draft.can_confirm_recipient) return apiError('FORBIDDEN', 'You cannot confirm WhatsApp consent.');
      if (!draft.parent_id || typeof input.confirmed !== 'boolean') {
        return apiError('VALIDATION_ERROR', 'Select a recipient and a consent action.');
      }
      if (input.confirmed) {
        if (!phone) return apiError('VALIDATION_ERROR', 'The recipient phone is invalid.');
        const [parent] = await tx.execute(sql`select id from public.parents
          where id = ${draft.parent_id} and phone = ${draft.parent_phone} for share`);
        if (!parent) return apiError('CONFLICT', 'The recipient phone changed. Review the latest details.');
        await tx.execute(sql`insert into public.learning_report_whatsapp_consents(parent_id, phone, confirmed_by)
          values (${draft.parent_id}, ${phone}, ${draft.actor_id})
          on conflict (parent_id) do update set phone = excluded.phone, confirmed_at = now(), confirmed_by = excluded.confirmed_by`);
      } else {
        await tx.execute(sql`delete from public.learning_report_whatsapp_consents where parent_id = ${draft.parent_id}`);
      }
      return apiSuccess(null);
    }
    if (draft.deliveries.some(({ status }) => status !== 'failed')) {
      return apiError('CONFLICT', 'This report already has an active or completed delivery.');
    }
    if (input.action === 'send') {
      if (input.confirmSend !== true || !phone || phone !== draft.consent_phone) {
        return apiError('VALIDATION_ERROR', 'Confirm sending to a verified guardian who has opted in.');
      }
      dispatchId = await reserveReportDelivery(tx, draft, draft.actor_id);
      return dispatchId ? apiSuccess(null, { status: 202 })
        : apiError('CONFLICT', 'The report cannot be sent. Review the draft, recipient, and WAHA configuration.');
    }
    if (['queued', 'running'].includes(draft.state)) return apiError('CONFLICT', 'The draft is already being generated.');
    if (input.action === 'generate') {
      if (draft.final_text && draft.final_text !== draft.ai_draft_text && input.confirmOverwrite !== true) {
        return apiError('CONFLICT', 'Confirm replacing the edited draft.');
      }
      await tx.execute(sql`update public.learning_reports set draft_state = 'queued', draft_error = null, auto_review_only = true, auto_eligible = false where id = ${draft.id}`);
    } else {
      const text = typeof input.text === 'string' ? input.text.trim() : '';
      if (!text || text.length > 4000) return apiError('VALIDATION_ERROR', 'Enter draft text of up to 4,000 characters.');
      await tx.execute(sql`update public.learning_reports set final_text = ${text},
        draft_state = 'ready', draft_error = null, auto_review_only = true, auto_eligible = false where id = ${draft.id}`);
    }
    return apiSuccess(null);
  }, true);
  const queuedDelivery = dispatchId;
  if (response.ok && queuedDelivery) after(async () => {
    try {
      await dispatchReportDelivery(queuedDelivery, false);
    } catch {
      console.error('Manual report dispatch could not be completed.');
    }
  });
  if (response.ok && input.action === 'generate') {
    const { id } = await context.params;
    after(() => runReportDraftsSafely(id));
  }
  return response;
}
