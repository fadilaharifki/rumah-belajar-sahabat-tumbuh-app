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
