import { toStoredStatus } from '@/lib/account-api-values';
import { randomBytes } from 'node:crypto';
import { sql } from 'drizzle-orm';
import { apiError, handleApiError } from '@/lib/api-response';
import { getDatabase } from '@/lib/database';
import { checkServerPermission, getSessionClient } from '@/lib/serverAuth';

export const uuidPattern = /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i;
export const defaultSubjects = ['Umum', 'Pendampingan'];

type Transaction = Parameters<Parameters<ReturnType<typeof getDatabase>['transaction']>[0]>[0];

export async function getGuruAccess() {
  const client = await getSessionClient();
  const { data: auth } = await client?.auth.getUser() ?? {};
  if (!client || !auth?.user) {
    return apiError('UNAUTHENTICATED', 'Sign in again to access teacher data.');
  }
  const { data: profile, error } = await client.from('users')
    .select('id, role_id, status, category')
    .eq('auth_user_id', auth.user.id).maybeSingle();
  if (error) throw error;
  if (profile?.status !== 'Aktif') return apiError('FORBIDDEN', 'An active account is required to access teacher data.');
  return {
    client,
    profile,
    can: (permission: string) => profile.role_id
      ? checkServerPermission(profile.role_id, permission, client)
      : Promise.resolve(false),
  };
}

export async function runGuruRequest(
  context: string,
  action: (access: Exclude<Awaited<ReturnType<typeof getGuruAccess>>, Response>) => Promise<Response>,
  permission?: string,
) {
  try {
    const access = await getGuruAccess();
    if (access instanceof Response) return access;
    if (permission && !(await access.can(permission))) {
      return apiError('FORBIDDEN', 'You do not have permission to access teacher data.');
    }
    if (!process.env.DATABASE_URL) return apiError('DATABASE_UNAVAILABLE', 'The database connection is not configured.');
    return await action(access);
  } catch (error) {
    return handleApiError(error, {
      context,
      message: 'The teacher request could not be completed.',
      database: true,
      databaseMessage: 'The database is temporarily unavailable. Try again shortly.',
      conflictMessage: 'The teacher change conflicts with existing data.',
    });
  }
}

export async function readGuruInput(request: Request) {
  const body: unknown = await request.json().catch(() => null);
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return apiError('VALIDATION_ERROR', 'The request body must be a JSON object.');
  }
  const input = body as Record<string, unknown>;
  for (const [key, max] of [['name', 255], ['email', 255], ['phone', 50], ['photo_url', Infinity], ['avatar_url', Infinity]] as const) {
    const value = input[key];
    if (value !== undefined && (typeof value !== 'string' || value.length > max)) {
      return apiError('VALIDATION_ERROR', `Invalid value for ${key}.`);
    }
  }
  const { session_rate, subjects, supervisor_id, status, reset_password, new_password } = input;
  if (session_rate !== undefined && (typeof session_rate !== 'number' || !Number.isFinite(session_rate) || session_rate < 0)) {
    return apiError('VALIDATION_ERROR', 'Invalid session rate.');
  }
  if (subjects !== undefined && (!Array.isArray(subjects) || subjects.some((item) => typeof item !== 'string'))) {
    return apiError('VALIDATION_ERROR', 'Invalid subject list.');
  }
  if (supervisor_id !== undefined && supervisor_id !== null && (typeof supervisor_id !== 'string' || !uuidPattern.test(supervisor_id))) {
    return apiError('VALIDATION_ERROR', 'Invalid supervisor ID.');
  }
  if (status !== undefined && !toStoredStatus(status)) {
    return apiError('VALIDATION_ERROR', 'Invalid teacher status.');
  }
  if ((reset_password !== undefined && typeof reset_password !== 'boolean') ||
      (new_password !== undefined && (typeof new_password !== 'string' || !new_password || Buffer.byteLength(new_password) > 72))) {
    return apiError('VALIDATION_ERROR', 'Invalid teacher password.');
  }
  return {
    name: input.name as string | undefined,
    email: input.email as string | undefined,
    phone: input.phone as string | undefined,
    photo: (input.photo_url || input.avatar_url) as string | undefined,
    session_rate,
    subjects: subjects as string[] | undefined,
    supervisor_id,
    status: toStoredStatus(status),
    reset_password,
    new_password,
  };
}

export function generateGuruPassword() {
  return `Gru${randomBytes(12).toString('base64url')}!`;
}

export async function resetGuruPassword(tx: Transaction, email: string, password: string) {
  const [result] = await tx.execute<{ updated: boolean }>(sql`
    select public.reset_user_password(${email}, ${password}) as updated
  `);
  if (!result?.updated) throw new Error('Failed to save the teacher password.');
}

export async function deleteGuru(ids: string[]) {
  // The teacher deletion trigger removes the associated application user.
  return getDatabase().execute<{ id: string }>(sql`
    delete from public.teachers where id = any(${'{' + ids.join(',') + '}'}::uuid[]) returning id
  `);
}
