import { sql } from 'drizzle-orm';
import { apiError, handleApiError } from '@/lib/api-response';
import { getDatabase } from '@/lib/database';
import { requireUserManagementAccess } from '../users/permissions';

export type Role = {
  id: string;
  name: string;
  description: string | null;
  permissions: string[];
};

type RoleTransaction = Parameters<Parameters<ReturnType<typeof getDatabase>['transaction']>[0]>[0];

export async function runRoleRequest(context: string, action: () => Promise<Response>) {
  try {
    const denied = await requireUserManagementAccess();
    if (denied) return denied;
    if (!process.env.DATABASE_URL) {
      return apiError('DATABASE_UNAVAILABLE', 'Koneksi database belum tersedia.');
    }
    return await action();
  } catch (error) {
    return handleApiError(error, {
      context,
      database: true,
      conflictMessage: 'Perubahan peran berbenturan dengan data yang ada.',
    });
  }
}

export async function readRoleInput(request: Request) {
  const body: unknown = await request.json().catch(() => null);
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return apiError('VALIDATION_ERROR', 'Isi request harus berupa objek JSON.');
  }

  const { name, description, permissions } = body as Record<string, unknown>;
  if (name !== undefined && (typeof name !== 'string' || !name.trim() || name.trim().length > 100)) {
    return apiError('VALIDATION_ERROR', 'Nama peran wajib diisi dan maksimal 100 karakter.');
  }
  if (description !== undefined && description !== null && typeof description !== 'string') {
    return apiError('VALIDATION_ERROR', 'Deskripsi peran tidak valid.');
  }
  if (permissions !== undefined && (
    !Array.isArray(permissions) ||
    permissions.some((key) => typeof key !== 'string' || !key.trim() || key.length > 100)
  )) {
    return apiError('VALIDATION_ERROR', 'Daftar izin peran tidak valid.');
  }

  return {
    name: typeof name === 'string' ? name.trim() : undefined,
    description: typeof description === 'string' ? description.trim() : description,
    permissions: permissions === undefined ? undefined : [...new Set<string>(permissions)],
  };
}

export async function permissionsExist(tx: RoleTransaction, permissions: string[]) {
  if (!permissions.length) return true;
  const keys = sql.join(permissions.map((key) => sql`${key}`), sql`, `);
  const rows = await tx.execute(sql`select key from public.permissions where key in (${keys}) for key share`);
  return rows.length === permissions.length;
}

export async function insertRolePermissions(tx: RoleTransaction, roleId: string, permissions: string[]) {
  if (!permissions.length) return;
  const rows = sql.join(permissions.map((key) => sql`(${roleId}, ${key})`), sql`, `);
  await tx.execute(sql`insert into public.role_permissions (role_id, permission_key) values ${rows}`);
}
