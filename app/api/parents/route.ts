import { sql } from 'drizzle-orm';
import { apiError, apiPaginated, apiSuccess, readPagination } from '@/lib/api-response';
import { getDatabase } from '@/lib/database';
import { getGuaranteedUniqueEmail } from '@/utils/emailUtils';
import { deleteParents, parentRoleId, readParentInput, resetParentPassword, runParentRequest, uuidPattern } from './shared';

export async function GET(request: Request) {
  return runParentRequest('GET /api/parents', 'parents:read', async () => {
    const params = new URL(request.url).searchParams;
    const pagination = readPagination(params);
    if (!pagination) return apiError('VALIDATION_ERROR', 'page must be a positive integer and pageSize must be between 1 and 100.');
    const { page, pageSize, offset } = pagination;
    const sortBy = params.get('sort_by');
    const column = sortBy && ['email', 'phone', 'address', 'created_at'].includes(sortBy)
      ? sql`p.${sql.identifier(sortBy)}`
      : sql`p.name`;
    const direction = params.get('sort_order') === 'desc' ? sql`desc` : sql`asc`;
    const search = params.get('search')?.trim();
    const where = search ? sql`where
      strpos(lower(p.name), lower(${search})) > 0
      or strpos(lower(p.email), lower(${search})) > 0
      or strpos(lower(p.phone), lower(${search})) > 0
      or strpos(lower(p.address), lower(${search})) > 0
      or exists (select 1 from public.students s where s.parent_id = p.id
        and strpos(lower(s.name), lower(${search})) > 0)
    ` : sql.empty();
    const query = sql`
      select p.id, p.name, p.phone, p.email, coalesce(p.address, '') as address,
        coalesce(nullif(p.avatar_url, ''), u.avatar_url, '') as avatar_url, u.role_id,
        case when u.status = 'Nonaktif' then 'inactive' else 'active' end as status,
        children.children_count, children.children_names
      from public.parents p
      left join public.users u on u.id = p.user_id
      cross join lateral (
        select count(*)::int as children_count,
          coalesce(array_agg(s.name order by s.name, s.id), '{}'::varchar[]) as children_names
        from public.students s where s.parent_id = p.id
      ) children
      ${where}
      order by ${column} ${direction}, p.id
    `;
    const db = getDatabase();
    if (!params.has('page') && !params.has('pageSize')) return apiSuccess(Array.from(await db.execute(query)));

    const { data, total } = await db.transaction(async (tx) => {
      const [count] = await tx.execute<{ total: number }>(sql`select count(*)::int as total from public.parents p ${where}`);
      const rows = await tx.execute(sql`${query} limit ${pageSize} offset ${offset}`);
      return { data: Array.from(rows), total: count.total };
    }, { isolationLevel: 'repeatable read', accessMode: 'read only' });
    return apiPaginated(data, { page, pageSize, total });
  });
}

export async function POST(request: Request) {
  return runParentRequest('POST /api/parents', 'parents:create', async () => {
    const input = await readParentInput(request);
    if (input instanceof Response) return input;
    const { name, phone, email, address, avatarUrl = '' } = input;
    if (!name || !phone) return apiError('VALIDATION_ERROR', 'Parent name and phone number are required.');
    const targetEmail = await getGuaranteedUniqueEmail(email, name, 'wali');

    return getDatabase().transaction(async (tx) => {
      const [parent] = await tx.execute<{ id: string; email: string; user_id: string | null }>(sql`
        insert into public.parents (name, phone, email, address, avatar_url)
        values (${name}, ${phone}, ${targetEmail}, ${address || null}, ${avatarUrl})
        returning *
      `);
      let userId = parent.user_id;
      if (!userId) {
        const [user] = await tx.execute<{ id: string }>(sql`
          insert into public.users (email, full_name, phone, category, role_id)
          values (${parent.email}, ${name}, ${phone}, 'Wali', ${parentRoleId})
          returning id
        `);
        userId = user.id;
        await tx.execute(sql`update public.parents set user_id = ${userId} where id = ${parent.id}`);
      }

      const password = await resetParentPassword(tx, parent.email);
      await tx.execute(sql`
        update public.users set full_name = ${name}, phone = ${phone}, avatar_url = ${avatarUrl} where id = ${userId}
      `);
      return apiSuccess({
        ...parent,
        user_id: userId,
        children_count: 0,
        children_names: [],
        role_id: parentRoleId,
        status: 'active',
        generated_password: password,
      }, { status: 201 });
    });
  });
}

export async function DELETE(request: Request) {
  return runParentRequest('DELETE /api/parents', 'parents:delete', async () => {
    const body: { ids?: unknown } | null = await request.json().catch(() => null);
    const ids = body?.ids;
    if (!Array.isArray(ids) || !ids.length || ids.some((id) => typeof id !== 'string' || !uuidPattern.test(id))) {
      return apiError('VALIDATION_ERROR', 'Invalid list of parent IDs.');
    }
    const deleted = await deleteParents(ids);
    return apiSuccess({ ids: deleted.map(({ id }) => id) });
  });
}
