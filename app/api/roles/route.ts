import { sql } from 'drizzle-orm';
import { apiError, apiPaginated, apiSuccess, readPagination } from '@/lib/api-response';
import { getDatabase } from '@/lib/database';
import { insertRolePermissions, permissionsExist, readRoleInput, runRoleRequest, type Role } from './shared';

export async function GET(request: Request) {
  return runRoleRequest('GET /api/roles', async () => {
    const params = new URL(request.url).searchParams;
    const pagination = readPagination(params);
    if (!pagination) {
      return apiError('VALIDATION_ERROR', 'page must be a positive integer and pageSize must be between 1 and 100.');
    }
    const { page, pageSize, offset } = pagination;
    const search = params.get('search')?.trim();
    const where = search ? sql`where (
      strpos(lower(r.name), lower(${search})) > 0
      or strpos(lower(coalesce(r.description, '')), lower(${search})) > 0
    )` : sql.empty();
    const sortOrder = params.get('sort_order') === 'desc' ? sql`desc` : sql`asc`;
    const orderBy = params.get('sort_by') === 'name'
      ? sql`lower(r.name) ${sortOrder}, r.id`
      : sql`r.created_at, r.id`;

    const { roles, total, permissions } = await getDatabase().transaction(async (tx) => {
      const [count] = await tx.execute<{ total: number }>(sql`
        select count(*)::int as total from public.roles r ${where}
      `);
      const roles = await tx.execute<Role>(sql`
        with page_roles as (
          select r.id, r.name, r.description, r.created_at
          from public.roles r
          ${where}
          order by ${orderBy}
          limit ${pageSize} offset ${offset}
        )
        select r.id, r.name, r.description, p.permissions
        from page_roles r
        cross join lateral (
          select coalesce(array_agg(rp.permission_key order by rp.permission_key), '{}'::varchar[]) as permissions
          from public.role_permissions rp
          where rp.role_id = r.id
        ) p
        order by ${orderBy}
      `);
      const permissions = await tx.execute<{ key: string; label: string; group: string }>(sql`
        select key, label, group_name as "group"
        from public.permissions
        order by group_name, label, key
      `);
      return { roles: Array.from(roles), total: count.total, permissions: Array.from(permissions) };
    }, { isolationLevel: 'repeatable read', accessMode: 'read only' });

    return apiPaginated(roles, { page, pageSize, total }, { permissions });
  });
}

export async function POST(request: Request) {
  return runRoleRequest('POST /api/roles', async () => {
    const input = await readRoleInput(request);
    if (input instanceof Response) return input;
    const { name, description, permissions = [] } = input;
    if (!name) return apiError('VALIDATION_ERROR', 'A role name is required.');

    return getDatabase().transaction(async (tx) => {
      if (!(await permissionsExist(tx, permissions))) {
        return apiError('VALIDATION_ERROR', 'One or more permissions are not registered.');
      }

      const [role] = await tx.execute<Omit<Role, 'permissions'>>(sql`
        insert into public.roles (name, description)
        values (${name}, ${description ?? null})
        returning id, name, description
      `);
      await insertRolePermissions(tx, role.id, permissions);
      return apiSuccess({ ...role, permissions }, { status: 201 });
    });
  });
}
