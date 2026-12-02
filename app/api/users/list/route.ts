import { sql } from 'drizzle-orm';
import { apiError, apiPaginated, handleApiError } from '@/lib/api-response';
import { getDatabase } from '@/lib/database';
import { requireUserManagementAccess } from '../permissions';
import { GET as getLegacyUsers } from '../route';

type UserListRow = {
  id: string;
  name: string;
  full_name: string;
  email: string;
  phone: string | null;
  avatar_url: string;
  category: string;
  role_id: string | null;
  role_name: string;
  status: string;
  created_at: string | null;
};

function getSortColumn(sortBy: string | null) {
  switch (sortBy) {
    case 'name':
    case 'full_name':
      return sql`u.full_name`;
    case 'email':
      return sql`u.email`;
    case 'category':
      return sql`u.category`;
    case 'status':
      return sql`u.status`;
    default:
      return sql`u.created_at`;
  }
}

function isRoleId(value: string) {
  return /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(value);
}

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const page = Number(params.get('page') ?? '1');
  const pageSize = Number(params.get('pageSize') ?? '10');
  const offset = (page - 1) * pageSize;
  if (!Number.isSafeInteger(page) || page < 1 || !Number.isSafeInteger(pageSize) ||
      pageSize < 1 || pageSize > 100 || !Number.isSafeInteger(offset)) {
    return apiError('VALIDATION_ERROR', 'page harus berupa bilangan bulat positif dan pageSize harus antara 1 dan 100.');
  }
  const search = params.get('search')?.trim() ?? '';
  const roleId = params.get('role_id');
  const invalidRoleId = roleId && roleId !== 'all' && !isRoleId(roleId);

  try {
    if (!process.env.DATABASE_URL) {
      if (invalidRoleId) {
        return apiError('VALIDATION_ERROR', 'ID peran tidak valid.');
      }
      const response = await getLegacyUsers(request);
      const { data, source, error } = await response.json();
      if (!response.ok || error) {
        return handleApiError(error, {
          context: 'GET /api/users/list (fallback)',
          message: 'Gagal mengambil daftar pengguna.',
        });
      }
      const needle = search.toLowerCase();
      const rows = (data as UserListRow[]).filter((row) =>
        row.full_name.toLowerCase().includes(needle) || row.email?.toLowerCase().includes(needle)
      );
      return apiPaginated(rows.slice(offset, offset + pageSize), { page, pageSize, total: rows.length }, { source });
    }

    const denied = await requireUserManagementAccess();
    if (denied) return denied;

    const category = params.get('category');
    const filters = [];
    if (category && category !== 'all') filters.push(sql`u.category = ${category}`);
    if (roleId && roleId !== 'all') {
      if (invalidRoleId) {
        return apiError('VALIDATION_ERROR', 'ID peran tidak valid.');
      }
      filters.push(sql`u.role_id = ${roleId}::uuid`);
    }
    if (search) {
      filters.push(sql`(
        strpos(lower(display.full_name), lower(${search})) > 0
        or strpos(lower(u.email), lower(${search})) > 0
      )`);
    }
    const where = filters.length ? sql`where ${sql.join(filters, sql` and `)}` : sql.empty();
    const direction = params.get('sort_order') === 'asc' ? sql`asc` : sql`desc`;
    const from = sql`
      from public.users u
      left join public.roles r on r.id = u.role_id
      cross join lateral (
        select coalesce(
          case when u.full_name is null or u.full_name in ('', 'Pengguna Baru', 'Pengguna') then
            coalesce(
              (select s.name from public.staff s where s.email = lower(trim(u.email)) and s.name <> '' order by s.id desc limit 1),
              (select p.name from public.parents p where p.email = lower(trim(u.email)) and p.name <> '' order by p.id desc limit 1),
              (select t.name from public.teachers t where t.email = lower(trim(u.email)) and t.name <> '' order by t.id desc limit 1)
            )
          end,
          nullif(u.full_name, ''),
          nullif(split_part(u.email, '@', 1), ''),
          'Pengguna'
        ) as full_name
      ) display
      ${where}
    `;
    const { data, total } = await getDatabase().transaction(async (tx) => {
      const [count] = await tx.execute<{ total: number }>(sql`select count(*)::int as total ${from}`);
      const data = await tx.execute<UserListRow>(sql`
        select
          u.id,
          display.full_name as name,
          display.full_name,
          u.email,
          u.phone,
          coalesce(u.avatar_url, '') as avatar_url,
          coalesce(nullif(u.category, ''), 'Pengguna') as category,
          u.role_id,
          coalesce(r.name, nullif(u.category, ''), 'Pengguna System') as role_name,
          coalesce(nullif(u.status::text, ''), 'Aktif') as status,
          u.created_at
        ${from}
        order by ${getSortColumn(params.get('sort_by'))} ${direction}, u.id
        limit ${pageSize} offset ${offset}
      `);
      return { data: Array.from(data), total: count.total };
    }, { isolationLevel: 'repeatable read', accessMode: 'read only' });

    return apiPaginated(data, { page, pageSize, total }, { source: 'drizzle' });
  } catch (error) {
    return handleApiError(error, {
      context: 'GET /api/users/list',
      message: 'Gagal mengambil daftar pengguna.',
      database: true,
    });
  }
}
