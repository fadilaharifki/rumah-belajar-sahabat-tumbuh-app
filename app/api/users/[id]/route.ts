import { sql, type SQL } from 'drizzle-orm';
import { apiError, apiSuccess, handleApiError } from '@/lib/api-response';
import { getDatabase } from '@/lib/database';
import { requireUserManagementAccess } from '../permissions';

type RouteContext = { params: Promise<{ id: string }> };
type User = {
  id: string;
  email: string;
  category: string;
  full_name: string;
};

const uuidPattern = /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i;

function getEntity(category: string) {
  if (category === 'Guru') {
    return { table: sql`public.teachers`, avatar: sql`photo_url`, hasStatus: true };
  }
  if (category === 'Wali') {
    return { table: sql`public.parents`, avatar: sql`avatar_url`, hasStatus: false };
  }
  if (category === 'Staff') {
    return { table: sql`public.staff`, avatar: sql`avatar_url`, hasStatus: true };
  }
}

export async function PUT(request: Request, { params }: RouteContext) {
  try {
    const denied = await requireUserManagementAccess();
    if (denied) return denied;

    const { id } = await params;
    if (!uuidPattern.test(id)) return apiError('VALIDATION_ERROR', 'ID pengguna tidak valid.');

    const body: unknown = await request.json().catch(() => null);
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      return apiError('VALIDATION_ERROR', 'Isi request harus berupa objek JSON.');
    }
    const { role_id, status, full_name, email, avatar_url } = body as Record<string, unknown>;
    if (role_id !== undefined && (typeof role_id !== 'string' || !uuidPattern.test(role_id))) {
      return apiError('VALIDATION_ERROR', 'ID peran tidak valid.');
    }
    if (status !== undefined && status !== 'Aktif' && status !== 'Nonaktif') {
      return apiError('VALIDATION_ERROR', 'Status pengguna tidak valid.');
    }
    if (full_name !== undefined && (typeof full_name !== 'string' || !full_name.trim() || full_name.length > 255)) {
      return apiError('VALIDATION_ERROR', 'Nama pengguna tidak valid.');
    }
    if (email !== undefined && (typeof email !== 'string' || email.length > 255 || !/^[^\s@]+@[^\s@]+$/.test(email.trim()))) {
      return apiError('VALIDATION_ERROR', 'Email pengguna tidak valid.');
    }
    if (avatar_url !== undefined && typeof avatar_url !== 'string') {
      return apiError('VALIDATION_ERROR', 'URL avatar tidak valid.');
    }

    const targetEmail = typeof email === 'string' ? email.trim().toLowerCase() : undefined;
    const updates: SQL[] = [];
    if (role_id) updates.push(sql`role_id = ${role_id}`);
    if (status) updates.push(sql`status = ${status}`);
    if (full_name) updates.push(sql`full_name = ${full_name}`);
    if (targetEmail) updates.push(sql`email = ${targetEmail}`);
    if (avatar_url) updates.push(sql`avatar_url = ${avatar_url}`);
    if (!updates.length) return apiError('VALIDATION_ERROR', 'Tidak ada perubahan data pengguna.');

    if (!process.env.DATABASE_URL) {
      return apiError('DATABASE_UNAVAILABLE', 'Koneksi database belum tersedia.');
    }

    return await getDatabase().transaction(async (tx) => {
      const [existing] = await tx.execute<User>(sql`
        select id, email, category, full_name from public.users where id = ${id} for update
      `);
      if (!existing) return apiError('NOT_FOUND', 'Pengguna tidak ditemukan.');

      if (role_id) {
        const [role] = await tx.execute(sql`select id from public.roles where id = ${role_id} for key share`);
        if (!role) return apiError('NOT_FOUND', 'Peran tidak ditemukan.');
      }

      const [updated] = await tx.execute<User>(sql`
        update public.users set ${sql.join(updates, sql`, `)} where id = ${id} returning *
      `);

      const entity = getEntity(existing.category);
      if (entity) {
        const entityUpdates = [];
        if (full_name) entityUpdates.push(sql`name = ${full_name}`);
        if (targetEmail) entityUpdates.push(sql`email = ${targetEmail}`);
        if (status && entity.hasStatus) entityUpdates.push(sql`status = ${status}`);
        if (avatar_url) entityUpdates.push(sql`${entity.avatar} = ${avatar_url}`);
        if (entityUpdates.length) {
          await tx.execute(sql`
            update ${entity.table} set ${sql.join(entityUpdates, sql`, `)}
            where user_id = ${id} or (user_id is null and email = ${existing.email})
          `);
        }
      }

      if (targetEmail && targetEmail !== existing.email.toLowerCase()) {
        const [sync] = await tx.execute<{ synced: boolean }>(sql`
          select public.sync_user_email(${existing.email}, ${targetEmail}, ${updated.full_name}) as synced
        `);
        if (!sync?.synced) throw new Error('Sinkronisasi email Supabase gagal.');
      }

      return apiSuccess(updated);
    });
  } catch (error) {
    return handleApiError(error, {
      context: 'PUT /api/users/[id]',
      message: 'Gagal memperbarui akun pengguna.',
      database: true,
      conflictMessage: 'Perubahan berbenturan dengan data yang sudah ada.',
    });
  }
}

export async function DELETE(_request: Request, { params }: RouteContext) {
  try {
    const denied = await requireUserManagementAccess();
    if (denied) return denied;

    const { id } = await params;
    if (!uuidPattern.test(id)) return apiError('VALIDATION_ERROR', 'ID pengguna tidak valid.');
    if (!process.env.DATABASE_URL) {
      return apiError('DATABASE_UNAVAILABLE', 'Koneksi database belum tersedia.');
    }

    const [deleted] = await getDatabase().execute<{ id: string }>(sql`
      delete from public.users where id = ${id} returning id
    `);
    if (!deleted) return apiError('NOT_FOUND', 'Pengguna tidak ditemukan.');
    return apiSuccess(deleted);
  } catch (error) {
    return handleApiError(error, {
      context: 'DELETE /api/users/[id]',
      message: 'Gagal menghapus akun pengguna.',
      database: true,
      conflictMessage: 'Pengguna masih terhubung dengan data lain.',
    });
  }
}
