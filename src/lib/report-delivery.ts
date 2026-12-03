import 'server-only';
import { sql } from 'drizzle-orm';
import { getDatabase } from '@/lib/database';

type Tx = Parameters<Parameters<ReturnType<typeof getDatabase>['transaction']>[0]>[0];
type DeliveryTarget = { id: string; parent_id: string | null; parent_phone: string | null; final_text: string | null };

export function normalizeReportPhone(value: string | null) {
  const raw = value?.trim() ?? '';
  if (!/^\+?[\d\s().-]+$/.test(raw)) return null;
  const digits = raw.replace(/\D/g, '');
  const phone = raw.startsWith('0') ? '62' + digits.slice(1) : digits;
  return /^[1-9]\d{7,14}$/.test(phone) ? phone : null;
}

function connection() {
  const url = process.env.WAHA_BASE_URL;
  const key = process.env.WAHA_API_KEY;
  const base = url && URL.canParse(url) ? new URL(url) : null;
  if (!base || !key || !['https:', 'http:'].includes(base.protocol) || base.username || base.password || base.search || base.hash) return null;
  return { url: base.href.replace(/\/$/, ''), key, session: process.env.WAHA_SESSION?.trim() || 'default' };
}

export async function reserveReportDelivery(tx: Tx, draft: DeliveryTarget, actor: string, automatic = false) {
  const config = connection();
  const phone = normalizeReportPhone(draft.parent_phone);
  if (!config || !phone || !draft.parent_id || !draft.final_text?.trim()) return null;

  const [attempt] = await tx.execute<{ id: string }>(sql`
    insert into public.learning_report_deliveries
      (report_id, parent_id, recipient_phone, message_text, sender_session, status, requested_by)
    select r.id, s.parent_id, ${phone}, r.final_text, ${config.session}, 'queued', ${actor}
    from public.learning_reports r
      join public.learning_sessions j on j.id = r.session_log_id
      join public.students s on s.id = r.student_id
      join public.parents p on p.id = s.parent_id
      join public.learning_report_whatsapp_consents c on c.parent_id = p.id
    where r.id = ${draft.id} and r.status = 'draft' and r.draft_state = 'ready'
      and j.approval_status = 'Valid' and r.source_fingerprint = public.learning_report_source(j)
      and p.id = ${draft.parent_id} and p.phone = ${draft.parent_phone} and c.phone = ${phone}
      and r.final_text = ${draft.final_text}
      ${automatic ? sql`and r.auto_eligible and r.delivery_mode = 'automatic'
        and r.auto_parent_id = p.id and r.auto_parent_phone = p.phone and c.confirmed_at <= r.created_at
        and exists(select 1 from public.app_settings a where a.key = 'reports.delivery'
          and a.value->>'mode' = 'automatic' and a.updated_at = r.delivery_mode_revision)
        and not exists(select 1 from public.learning_report_deliveries prior where prior.report_id = r.id)` : sql.empty()}
    on conflict (report_id) where status <> 'failed' do nothing returning id
  `);
  return attempt?.id ?? null;
}

async function applyAck(tx: Tx, session: string, id: string) {
  await tx.execute(sql`
    update public.learning_report_deliveries d
    set status = case when a.ack >= 3 then 'read'
          when a.ack = 2 and d.status <> 'read' then 'delivered'
          when a.ack = 1 and d.status in ('sending','unknown','failed') then 'sent'
          when a.ack = -1 and d.status in ('sent','sending','unknown') then 'failed'
          else d.status end,
        delivered_at = case when a.ack >= 2 then coalesce(d.delivered_at, now()) else d.delivered_at end,
        sent_at = case when a.ack >= 1 then coalesce(d.sent_at, now()) else d.sent_at end,
        read_at = case when a.ack >= 3 then coalesce(d.read_at, now()) else d.read_at end,
        error_code = case when a.ack >= 1 then null
          when a.ack = -1 and d.status in ('sent','sending','unknown') then 'waha_ack_error'
          else d.error_code end
    from public.learning_report_message_acks a
    where a.sender_session = ${session} and a.provider_message_id = ${id}
      and d.sender_session = a.sender_session and d.provider_message_id = a.provider_message_id
      and (d.status <> 'failed' or not exists (
        select 1 from public.learning_report_deliveries later
        where later.report_id = d.report_id and later.id <> d.id and later.created_at >= d.created_at
      ))
  `);
}

async function lockMessage(tx: Tx, session: string, id: string) {
  await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${JSON.stringify([session, id])}, 0))`);
}

export async function recordReportAck(session: string, id: string, ack: number) {
  const db = getDatabase();
  await db.transaction(async (tx) => {
    await lockMessage(tx, session, id);
    await tx.execute(sql`
      insert into public.learning_report_message_acks(sender_session, provider_message_id, ack)
      select ${session}, ${id}, ${ack}
      where exists(select 1 from public.learning_report_deliveries d where d.sender_session = ${session}
        and (d.provider_message_id = ${id} or d.status in ('sending','unknown')))
      on conflict (sender_session, provider_message_id) do update
        set ack = case when excluded.ack = 0 then learning_report_message_acks.ack
          when excluded.ack = -1 and learning_report_message_acks.ack < 2 then -1
          when excluded.ack > learning_report_message_acks.ack then excluded.ack
          else learning_report_message_acks.ack end
    `);
    await applyAck(tx, session, id);
  });
}

export async function dispatchReportDelivery(attemptId: string, automatic: boolean) {
  const db = getDatabase();
  const config = connection();
  if (!config) return;
  // Moving queued to sending is the handoff. The same attempt cannot call WAHA twice.
  const [attempt] = await db.execute<{ phone: string; text: string }>(sql`
    update public.learning_report_deliveries d set status = 'sending'
    from public.learning_reports r, public.learning_sessions j, public.students s,
      public.parents p, public.learning_report_whatsapp_consents c
    where d.id = ${attemptId} and d.status = 'queued' and d.sender_session = ${config.session}
      and r.id = d.report_id and j.id = r.session_log_id and j.approval_status = 'Valid'
      and r.source_fingerprint = public.learning_report_source(j) and r.status = 'draft'
      and r.draft_state = 'ready' and r.final_text = d.message_text
      and s.id = r.student_id and p.id = s.parent_id and p.id = d.parent_id
      and c.parent_id = p.id and c.phone = d.recipient_phone
      and (case when btrim(p.phone) like '0%' then '62' || substring(regexp_replace(p.phone, '[^0-9]', '', 'g') from 2)
          else regexp_replace(p.phone, '[^0-9]', '', 'g') end) = d.recipient_phone
      ${automatic ? sql`and r.auto_eligible and r.auto_parent_id = p.id and r.auto_parent_phone = p.phone and c.confirmed_at <= r.created_at
        and exists(select 1 from public.app_settings a where a.key = 'reports.delivery'
          and a.value->>'mode' = 'automatic' and a.updated_at = r.delivery_mode_revision)` : sql.empty()}
    returning d.recipient_phone as phone, d.message_text as text
  `);
  if (!attempt) {
    await db.execute(sql`update public.learning_report_deliveries set status = 'failed', error_code = 'review_required'
      where id = ${attemptId} and status = 'queued'`);
    return;
  }

  let messageId: string | null = null;
  let rejected = false;
  try {
    const response = await fetch(config.url + '/api/sendText', {
      method: 'POST',
      headers: { 'X-Api-Key': config.key, 'Content-Type': 'application/json' },
      body: JSON.stringify({ session: config.session, chatId: attempt.phone + '@c.us', text: attempt.text }),
      signal: AbortSignal.timeout(12_000),
      redirect: 'error',
    });
    rejected = [400, 401, 403, 404, 422].includes(response.status);
    if (response.ok) {
      const result = await response.json();
      if (typeof result?.id === 'string' && result.id.trim() && result.id.length <= 512) messageId = result.id.trim();
    }
  } catch {
    // WAHA may have accepted the request before the connection failed.
  }

  if (!messageId) {
    await db.execute(sql`update public.learning_report_deliveries set status = ${rejected ? 'failed' : 'unknown'}, error_code = ${rejected ? 'waha_rejected' : 'unconfirmed'}
      where id = ${attemptId} and status = 'sending'`);
    return;
  }

  const id = messageId;
  await db.transaction(async (tx) => {
    await lockMessage(tx, config.session, id);
    await tx.execute(sql`update public.learning_report_deliveries
      set provider_message_id = ${id}, status = 'sent', sent_at = now(), error_code = null
      where id = ${attemptId} and status in ('sending','unknown')`);
    await applyAck(tx, config.session, id);
  });
}

export async function tryAutomaticReportDelivery(reportId: string) {
  const db = getDatabase();
  const attempt = await db.transaction(async (tx) => {
    const [draft] = await tx.execute<DeliveryTarget & { created_by: string }>(sql`
      select r.id, r.created_by, r.final_text, p.id as parent_id, p.phone as parent_phone
      from public.learning_reports r join public.students s on s.id = r.student_id
      join public.parents p on p.id = s.parent_id
      where r.id = ${reportId} and r.auto_eligible for update of r
    `);
    return draft ? reserveReportDelivery(tx, draft, draft.created_by, true) : null;
  });
  if (attempt) await dispatchReportDelivery(attempt, true);
}

export async function recoverReportDeliveryStatuses() {
  const db = getDatabase();
  await db.execute(sql`
    update public.learning_report_deliveries
    set status = case when status = 'queued' then 'failed' else 'unknown' end,
        error_code = case when status = 'queued' then 'review_required' else 'unconfirmed' end
    where status in ('queued', 'sending') and updated_at < now() - interval '2 minutes'
  `);
  await db.execute(sql`delete from public.learning_report_message_acks where received_at < now() - interval '7 days'`);
}

export async function recoverAutomaticReportDeliveries() {
  const candidates = await getDatabase().execute<{ id: string }>(sql`
    select r.id from public.learning_reports r
    join public.app_settings a on a.key = 'reports.delivery' and a.updated_at = r.delivery_mode_revision
    join public.students s on s.id = r.student_id
    join public.learning_report_whatsapp_consents c on c.parent_id = s.parent_id and c.confirmed_at <= r.created_at
    where r.delivery_mode = 'automatic' and r.auto_eligible and r.draft_state = 'ready' and r.status = 'draft'
      and a.value ->> 'mode' = 'automatic'
      and not exists(select 1 from public.learning_report_deliveries d where d.report_id = r.id)
    order by r.created_at limit 12
  `);
  await Promise.all(candidates.map(({ id }) => tryAutomaticReportDelivery(id)));
}
