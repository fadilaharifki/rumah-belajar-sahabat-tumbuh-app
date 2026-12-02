import { randomBytes } from 'node:crypto';
import { sql } from 'drizzle-orm';
import { apiError, handleApiError } from '@/lib/api-response';
import { getDatabase } from '@/lib/database';
import { checkServerPermission, getSessionClient } from '@/lib/serverAuth';

export const staffRoleId = '44444444-4444-4444-4444-000000000004';
export const uuidPattern = /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i;
type StaffPermission = 'staff:read' | 'staff:create' | 'staff:update' | 'staff:delete';
type Transaction = Parameters<Parameters<ReturnType<typeof getDatabase>['transaction']>[0]>[0];

export async function runStaffRequest(context: string, permission: StaffPermission, action: () => Promise<Response>) {
  try {
    const client = await getSessionClient();
    const { data: auth } = await client?.auth.getUser() ?? {};
    if (!client || !auth?.user) {
      return apiError('UNAUTHENTICATED', 'Silakan masuk kembali untuk mengakses data staf.');
    }
    const { data: profile, error } = await client.from('users')
      .select('role_id, status')
      .eq('auth_user_id', auth.user.id).maybeSingle();
    if (error) throw error;
    if (profile?.status !== 'Aktif' || !profile.role_id ||
        !(await checkServerPermission(profile.role_id, permission, client))) {
      return apiError('FORBIDDEN', 'Anda tidak memiliki izin untuk mengakses data staf.');
    }
    if (!process.env.DATABASE_URL) return apiError('DATABASE_UNAVAILABLE', 'Koneksi database belum tersedia.');
    return await action();
  } catch (error) {
    return handleApiError(error, {
      context,
      database: true,
      conflictMessage: 'Perubahan staf berbenturan dengan data yang sudah ada.',
    });
  }
}

export async function readStaffInput(request: Request) {
  const body: unknown = await request.json().catch(() => null);
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return apiError('VALIDATION_ERROR', 'Isi request harus berupa objek JSON.');
  }
  const input = body as Record<string, unknown>;
  for (const [key, max] of [['name', 255], ['email', 255], ['phone', 50], ['role_title', 150], ['avatar_url', Infinity]] as const) {
    const value = input[key];
    if (value !== undefined && (typeof value !== 'string' || value.length > max)) {
      return apiError('VALIDATION_ERROR', `Nilai ${key} tidak valid.`);
    }
  }
  const { status, reset_password } = input;
  if (status !== undefined && status !== 'Aktif' && status !== 'Nonaktif') {
    return apiError('VALIDATION_ERROR', 'Status staf tidak valid.');
  }
  if (reset_password !== undefined && typeof reset_password !== 'boolean') {
    return apiError('VALIDATION_ERROR', 'Permintaan reset password tidak valid.');
  }
  return {
    name: (input.name as string | undefined)?.trim(),
    email: (input.email as string | undefined)?.trim(),
    phone: (input.phone as string | undefined)?.trim(),
    roleTitle: (input.role_title as string | undefined)?.trim(),
    avatarUrl: input.avatar_url as string | undefined,
    status,
    resetPassword: reset_password,
  };
}

export async function resetStaffPassword(tx: Transaction, email: string) {
  const password = `Stf${randomBytes(12).toString('base64url')}!`;
  const [result] = await tx.execute<{ updated: boolean }>(sql`
    select public.reset_user_password(${email}, ${password}) as updated
  `);
  if (!result?.updated) throw new Error('Password staf gagal disimpan.');
  return password;
}

export async function deleteStaff(ids: string[]) {
  // The staff deletion trigger removes the corresponding application account.
  return getDatabase().execute<{ id: string }>(sql`
    delete from public.staff
    where id = any(${'{' + ids.join(',') + '}'}::uuid[])
    returning id
  `);
}
