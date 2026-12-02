import { toApiStatus } from '@/lib/account-api-values';
import { sql } from 'drizzle-orm';
import { apiError, apiPaginated, apiSuccess, readPagination } from '@/lib/api-response';
import { getDatabase } from '@/lib/database';
import { getGuaranteedUniqueEmail } from '@/utils/emailUtils';
import { deleteStaff, readStaffInput, resetStaffPassword, runStaffRequest, staffRoleId, uuidPattern } from './shared';

export async function GET(request: Request) {
  return runStaffRequest('GET /api/staff', 'staff:read', async () => {
    const params = new URL(request.url).searchParams;
    const pagination = readPagination(params);
    if (!pagination) return apiError('VALIDATION_ERROR', 'page must be a positive integer and pageSize must be between 1 and 100.');
    const { page, pageSize, offset } = pagination;
    const sortBy = params.get('sort_by');
    const column = sortBy && ['email', 'phone', 'role_title', 'created_at'].includes(sortBy)
      ? sql`s.${sql.identifier(sortBy)}`
      : sql`s.name`;
    const direction = params.get('sort_order') === 'desc' ? sql`desc` : sql`asc`;
    const search = params.get('search')?.trim();
    const where = search ? sql`where
      strpos(lower(s.name), lower(${search})) > 0
      or strpos(lower(s.email), lower(${search})) > 0
      or strpos(lower(s.phone), lower(${search})) > 0
      or strpos(lower(coalesce(r.name, s.role_title)), lower(${search})) > 0
      or strpos(lower(s.role_title), lower(${search})) > 0
    ` : sql.empty();
    const from = sql`
      from public.staff s
      left join public.users u on u.id = s.user_id
      left join public.roles r on r.id = u.role_id
      ${where}
    `;
    const query = sql`
      select s.id, s.name, s.email, s.phone,
        coalesce(nullif(s.avatar_url, ''), u.avatar_url, '') as avatar_url,
        coalesce(nullif(s.role_title, ''), 'Staff Operasional') as role_title,
        coalesce(r.name, nullif(s.role_title, ''), 'Staff Operasional') as role_name,
        u.role_id,
        case when coalesce(u.status::text, s.status::text) = 'Nonaktif' then 'inactive' else 'active' end as status
      ${from}
      order by ${column} ${direction}, s.id
    `;
    const db = getDatabase();
    if (!params.has('page') && !params.has('pageSize')) return apiSuccess(Array.from(await db.execute(query)));

    const { data, total } = await db.transaction(async (tx) => {
      const [count] = await tx.execute<{ total: number }>(sql`select count(*)::int as total ${from}`);
      const rows = await tx.execute(sql`${query} limit ${pageSize} offset ${offset}`);
      return { data: Array.from(rows), total: count.total };
    }, { isolationLevel: 'repeatable read', accessMode: 'read only' });
    return apiPaginated(data, { page, pageSize, total });
  });
}

export async function POST(request: Request) {
  return runStaffRequest('POST /api/staff', 'staff:create', async () => {
    const input = await readStaffInput(request);
    if (input instanceof Response) return input;
    const { name, email, phone, avatarUrl = '', roleTitle } = input;
    if (!name || !email || !phone) return apiError('VALIDATION_ERROR', 'Staff name, email, and phone number are required.');
    const cleanEmail = await getGuaranteedUniqueEmail(email, name, 'staff');

    return getDatabase().transaction(async (tx) => {
      const [user] = await tx.execute<{ id: string }>(sql`
        insert into public.users (email, full_name, phone, avatar_url, category, role_id)
        values (${cleanEmail}, ${name}, ${phone}, ${avatarUrl}, 'Staff', ${staffRoleId})
        returning id
      `);
      const [staff] = await tx.execute(sql`
        insert into public.staff (user_id, name, email, phone, avatar_url, role_title)
        values (${user.id}, ${name}, ${cleanEmail}, ${phone}, ${avatarUrl}, ${roleTitle || 'Staff Operasional'})
        returning *
      `);
      const password = await resetStaffPassword(tx, cleanEmail);
      await tx.execute(sql`update public.users set full_name = ${name}, phone = ${phone} where id = ${user.id}`);
      return apiSuccess({ ...staff, status: toApiStatus(staff.status), role_id: staffRoleId, generated_password: password }, { status: 201 });
    });
  });
}

export async function DELETE(request: Request) {
  return runStaffRequest('DELETE /api/staff', 'staff:delete', async () => {
    const body: { ids?: unknown } | null = await request.json().catch(() => null);
    const ids = body?.ids;
    if (!Array.isArray(ids) || !ids.length || ids.some((id) => typeof id !== 'string' || !uuidPattern.test(id))) {
      return apiError('VALIDATION_ERROR', 'Invalid list of staff IDs.');
    }
    const deleted = await deleteStaff(ids);
    return apiSuccess({ ids: deleted.map(({ id }) => id) });
  });
}
