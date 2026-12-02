import { sql, type SQL } from 'drizzle-orm';
import { apiError, apiSuccess } from '@/lib/api-response';
import { getDatabase } from '@/lib/database';
import { insertRolePermissions, permissionsExist, readRoleInput, runRoleRequest } from '../shared';

type RouteContext = { params: Promise<{ id: string }> };
const ownerRoleId = '11111111-1111-1111-1111-000000000001';
const uuidPattern = /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i;

function validateEditableRole(id: string) {
  if (!uuidPattern.test(id)) return apiError('VALIDATION_ERROR', 'ID peran tidak valid.');
  if (id === ownerRoleId) return apiError('FORBIDDEN', 'Peran Pemilik dilindungi.');
}

export async function PUT(request: Request, { params }: RouteContext) {
  return runRoleRequest('PUT /api/roles/[id]', async () => {
    const { id } = await params;
    const invalid = validateEditableRole(id);
    if (invalid) return invalid;

    const input = await readRoleInput(request);
    if (input instanceof Response) return input;
    const { name, description, permissions } = input;
    const updates: SQL[] = [];
    if (name !== undefined) updates.push(sql`name = ${name}`);
    if (description !== undefined) updates.push(sql`description = ${description}`);
    if (!updates.length && permissions === undefined) {
      return apiError('VALIDATION_ERROR', 'Tidak ada perubahan peran.');
    }

    return getDatabase().transaction(async (tx) => {
      const [role] = await tx.execute(sql`select id from public.roles where id = ${id} for update`);
      if (!role) return apiError('NOT_FOUND', 'Peran tidak ditemukan.');
      if (permissions && !(await permissionsExist(tx, permissions))) {
        return apiError('VALIDATION_ERROR', 'Salah satu izin peran tidak terdaftar.');
      }

      if (updates.length) {
        await tx.execute(sql`update public.roles set ${sql.join(updates, sql`, `)} where id = ${id}`);
      }
      if (permissions) {
        await tx.execute(sql`delete from public.role_permissions where role_id = ${id}`);
        await insertRolePermissions(tx, id, permissions);
      }
      return apiSuccess({ id });
    });
  });
}

export async function DELETE(_request: Request, { params }: RouteContext) {
  return runRoleRequest('DELETE /api/roles/[id]', async () => {
    const { id } = await params;
    const invalid = validateEditableRole(id);
    if (invalid) return invalid;

    const [role] = await getDatabase().execute<{ id: string }>(sql`
      delete from public.roles where id = ${id} returning id
    `);
    if (!role) return apiError('NOT_FOUND', 'Peran tidak ditemukan.');
    return apiSuccess(role);
  });
}
