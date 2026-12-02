import { toStoredStatus } from '@/lib/account-api-values';
import { randomBytes } from 'node:crypto';
import { sql } from 'drizzle-orm';
import { apiError, handleApiError } from '@/lib/api-response';
import { getDatabase } from '@/lib/database';
import { checkServerPermission, getSessionClient } from '@/lib/serverAuth';

export const parentRoleId = '33333333-3333-3333-3333-000000000003';
export const uuidPattern = /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i;
type ParentPermission = 'parents:read' | 'parents:create' | 'parents:update' | 'parents:delete';
type Transaction = Parameters<Parameters<ReturnType<typeof getDatabase>['transaction']>[0]>[0];

export async function runParentRequest(context: string, permission: ParentPermission | null, action: (scope: { parentUserId: string | null }) => Promise<Response>) {
  try {
    const client = await getSessionClient();
    const { data: auth } = await client?.auth.getUser() ?? {};
    if (!client || !auth?.user) {
      return apiError('UNAUTHENTICATED', 'Sign in again to access parent data.');
    }
    const { data: profile, error } = await client.from('users')
      .select('id, category, role_id, status')
      .eq('auth_user_id', auth.user.id).maybeSingle();
    if (error) throw error;
    if (profile?.status !== 'Aktif' || (permission &&
        (!profile.role_id || !(await checkServerPermission(profile.role_id, permission, client))))) {
      return apiError('FORBIDDEN', 'You do not have permission to access parent data.');
    }
    if (!process.env.DATABASE_URL) return apiError('DATABASE_UNAVAILABLE', 'The database connection is not configured.');
    return await action({
      parentUserId: profile.category === 'Wali' || profile.role_id === parentRoleId ? profile.id : null,
    });
  } catch (error) {
    return handleApiError(error, {
      context,
      message: 'The parent request could not be completed.',
      database: true,
      databaseMessage: 'The database is temporarily unavailable. Try again shortly.',
      conflictMessage: 'The parent change conflicts with existing data.',
    });
  }
}

export async function readParentInput(request: Request) {
  const body: unknown = await request.json().catch(() => null);
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return apiError('VALIDATION_ERROR', 'The request body must be a JSON object.');
  }
  const input = body as Record<string, unknown>;
  for (const [key, max] of [['name', 255], ['email', 255], ['phone', 50], ['address', Infinity], ['avatar_url', Infinity]] as const) {
    const value = input[key];
    if (value !== undefined && (typeof value !== 'string' || value.length > max)) {
      return apiError('VALIDATION_ERROR', `Invalid value for ${key}.`);
    }
  }
  const { status, reset_password } = input;
  if (status !== undefined && !toStoredStatus(status)) {
    return apiError('VALIDATION_ERROR', 'Invalid parent status.');
  }
  if (reset_password !== undefined && typeof reset_password !== 'boolean') {
    return apiError('VALIDATION_ERROR', 'Invalid password reset request.');
  }
  return {
    name: (input.name as string | undefined)?.trim(),
    email: (input.email as string | undefined)?.trim(),
    phone: (input.phone as string | undefined)?.trim(),
    address: (input.address as string | undefined)?.trim(),
    avatarUrl: input.avatar_url as string | undefined,
    status: toStoredStatus(status),
    resetPassword: reset_password,
  };
}

export async function resetParentPassword(tx: Transaction, email: string) {
  const password = `Wli${randomBytes(12).toString('base64url')}!`;
  const [result] = await tx.execute<{ updated: boolean }>(sql`
    select public.reset_user_password(${email}, ${password}) as updated
  `);
  if (!result?.updated) throw new Error('Failed to save the parent password.');
  return password;
}

export async function deleteParents(ids: string[]) {
  // The parent deletion trigger removes the corresponding application account.
  return getDatabase().execute<{ id: string }>(sql`
    delete from public.parents
    where id = any(${'{' + ids.join(',') + '}'}::uuid[])
    returning id
  `);
}
