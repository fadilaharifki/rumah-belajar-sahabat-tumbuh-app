import { sql } from 'drizzle-orm';
import { apiError, apiPaginated, apiSuccess, readPagination } from '@/lib/api-response';
import { getDatabase } from '@/lib/database';
import { normalizeReportPhone } from '@/lib/report-delivery';
import { runSession } from '../attendance/shared';
import { isId } from '../attendance/group';
import { reportPermission, reportTeacherScope } from '../approval/reports/scope';

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const pagination = readPagination(params);
  const tab = params.get('tab') ?? 'pending';
  const reportId = params.get('id');
  if (!pagination || !['pending', 'review', 'history'].includes(tab) || (reportId !== null && !isId(reportId))) {
    return apiError('VALIDATION_ERROR', 'Invalid report filters.');
  }

  const response = await runSession((_, userId) => getDatabase().transaction(async (tx) => {
    const [actor] = await tx.execute(sql`
      select u.id from public.users u where u.auth_user_id = ${userId} and u.status = 'Aktif'
        and ${reportPermission('read')}
    `);
    if (!actor) return apiError('FORBIDDEN', 'You do not have permission to view report deliveries.');

    const reports = sql`
      from public.learning_report_tracking v
      join public.learning_reports r on r.id = v.report_id
      join public.learning_sessions j on j.id = v.session_log_id
      join public.teachers t on t.id = j.teacher_id
      join public.users u on u.auth_user_id = ${userId} and u.status = 'Aktif'
      where j.kind = 'journal' and ${reportPermission('read')} and ${reportTeacherScope}
    `;
    const current = sql`(j.approval_status = 'Valid' and r.status = 'draft'
      and r.draft_state <> 'stale' and r.source_fingerprint = public.learning_report_source(j)
      and not exists (
        select 1 from public.learning_reports newer
        where newer.session_log_id = j.id and newer.version > r.version
          and newer.status = 'draft' and newer.draft_state <> 'stale'
          and newer.source_fingerprint = r.source_fingerprint
      ))`;
    const columns = sql`v.report_id, v.student_name, v.parent_name, v.recipient_phone, v.draft_state,
      v.delivery_status, v.delivery_error, v.attempt_count::int, v.sent_at, v.last_attempt_at,
      j.session_number, j.session_date::text, j.id as journal_id, ${current} as can_edit`;

    if (reportId) {
      const [report] = await tx.execute(sql`
        select ${columns}, v.final_text,
          coalesce((select jsonb_agg(to_jsonb(attempt) order by attempt.created_at desc, attempt.id desc)
            from (
              select d.id, d.recipient_phone, d.message_text, d.created_at, d.sent_at,
                d.delivered_at, d.read_at,
                case when d.status = 'sending' and d.updated_at < now() - interval '2 minutes'
                  then 'unknown' else d.status end as status,
                case when d.status = 'sending' and d.updated_at < now() - interval '2 minutes'
                  then 'unconfirmed' else d.error_code end as error_code
              from public.learning_report_deliveries d where d.report_id = v.report_id
            ) attempt), '[]'::jsonb) as attempts
        ${reports} and v.report_id = ${reportId} and (${current} or v.attempt_count > 0)
      `);
      return report ? apiSuccess(report) : apiError('NOT_FOUND', 'Report not found.');
    }

    const filter = tab === 'pending'
      ? sql`v.delivery_status = 'not_sent' and ${current}`
      : tab === 'review'
        ? sql`v.delivery_status in ('failed', 'unknown')`
        : sql`v.delivery_status in ('queued', 'sending', 'sent', 'delivered', 'read')`;
    const [{ total }] = await tx.execute<{ total: number }>(sql`select count(*)::int as total ${reports} and ${filter}`);
    const page = Math.min(pagination.page, Math.max(1, Math.ceil(total / pagination.pageSize)));
    const rows = await tx.execute<{ recipient_phone: string | null }>(sql`
      select ${columns} ${reports} and ${filter}
      order by coalesce(v.last_attempt_at, v.report_created_at) desc, v.report_id desc
      limit ${pagination.pageSize} offset ${(page - 1) * pagination.pageSize}
    `);
    return apiPaginated(rows.map((row) => ({ ...row, recipient_phone_valid: Boolean(normalizeReportPhone(row.recipient_phone)) })),
      { page, pageSize: pagination.pageSize, total });
  }, { isolationLevel: 'repeatable read', accessMode: 'read only' }));
  response.headers.set('Cache-Control', 'private, no-store');
  return response;
}
