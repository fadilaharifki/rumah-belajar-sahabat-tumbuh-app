import { sql } from 'drizzle-orm';

const reportOwner = sql`(u.category = 'Pemilik' or u.role_id = '11111111-1111-1111-1111-000000000001')`;

export function reportPermission(action: 'read' | 'manage' | 'send') {
  return sql`(${reportOwner} or exists (
    select 1 from public.role_permissions p
    where p.role_id = u.role_id and p.permission_key = ${'report_deliveries:' + action}
  ))`;
}

export const reportTeacherScope = sql`(${reportOwner}
  or t.user_id in (u.id, u.auth_user_id)
  or t.supervisor_id in (u.id, u.auth_user_id))`;

// The caller aliases the report as r and the current profile as u.
export const reportSummaryScope = sql`not exists (
  select 1 from unnest(r.source_session_log_ids) as source(journal_id)
  left join public.learning_sessions j on j.id = source.journal_id
  left join public.teachers t on t.id = j.teacher_id
  where j.id is null or j.student_id is distinct from r.student_id
    or not coalesce(${reportTeacherScope}, false)
)`;
