import { sql, type SQL } from 'drizzle-orm';
import { apiError, handleApiError } from '@/lib/api-response';
import { getDatabase } from '@/lib/database';
import { getSessionClient } from '@/lib/serverAuth';

type Client = NonNullable<Awaited<ReturnType<typeof getSessionClient>>>;
type Actor = {
  id: string;
  auth_user_id: string;
  category: string;
  owner: boolean;
  permissions: string[];
};
type Tx = Parameters<Parameters<ReturnType<typeof getDatabase>['transaction']>[0]>[0];

export function can(actor: Actor, action: string) {
  return actor.owner || actor.permissions.includes(`attendance:${action}`);
}

export function attendanceException(error: unknown) {
  const cause = error && typeof error === 'object' && 'cause' in error ? error.cause : error;
  const code = cause && typeof cause === 'object' && 'code' in cause ? cause.code : null;
  switch (code) {
    case 'PGRST301':
    case 'PGRST303':
      return apiError('UNAUTHENTICATED', 'Sign in again to access attendance.');
    case '42501':
      return apiError('FORBIDDEN', 'You do not have permission to perform this attendance action.');
    case 'P0002':
      return apiError('NOT_FOUND', 'Attendance or meeting not found.');
    case 'PGRST202':
      return apiError('DATABASE_UNAVAILABLE', 'The required attendance function is unavailable.');
    case '22023':
    case '22007':
    case '22008':
    case '22P02':
      return apiError('VALIDATION_ERROR', 'The attendance data is invalid for this action.');
    default:
      return handleApiError(error, {
        context: 'Attendance request failed',
        message: 'The attendance request could not be completed.',
        database: true,
        databaseMessage: 'The database is temporarily unavailable.',
        conflictMessage: 'The attendance change conflicts with existing data.',
      });
  }
}

export async function runSession(handler: (client: Client, userId: string) => Promise<Response>) {
  try {
    const client = await getSessionClient();
    const { data, error } = await client?.auth.getUser() ?? {};
    if (error?.status && error.status >= 500) {
      return apiError('DATABASE_UNAVAILABLE', 'The authentication service is temporarily unavailable.');
    }
    if (!client || !data?.user) return apiError('UNAUTHENTICATED', 'Sign in again to access attendance.');
    return await handler(client, data.user.id);
  } catch (error) {
    return attendanceException(error);
  }
}

export function runAttendance(
  actions: string[],
  handler: (tx: Tx, actor: Actor, client: Client) => Promise<Response>,
  { snapshot = false } = {},
) {
  return runSession(async (client, userId) => {
    if (!process.env.DATABASE_URL) {
      return apiError('DATABASE_UNAVAILABLE', 'The database connection is not configured.');
    }
    return getDatabase().transaction(async (tx) => {
      const [actor] = await tx.execute<Actor>(sql`
        select u.id, u.auth_user_id, u.category::text,
          coalesce(u.category = 'Pemilik' or u.role_id = '11111111-1111-1111-1111-000000000001', false) as owner,
          array(select permission_key::text from public.role_permissions where role_id = u.role_id) as permissions
        from public.users u where u.auth_user_id = ${userId} and u.status = 'Aktif'
      `);
      if (!actor || !actions.some((action) => can(actor, action))) {
        return apiError('FORBIDDEN', 'You do not have permission to access attendance.');
      }

      await tx.execute(sql`set local role authenticated`);
      await tx.execute(sql`select set_config('request.jwt.claims', ${JSON.stringify({ sub: userId, role: 'authenticated' })}, true)`);
      return handler(tx, actor, client);
    }, snapshot ? { isolationLevel: 'repeatable read', accessMode: 'read only' } : undefined);
  });
}

export function attendanceScope(actor: Actor): SQL {
  if (!actor.owner && actor.category === 'Guru') {
    return sql`t.user_id in (${actor.id}, ${actor.auth_user_id})`;
  }
  if (!actor.owner && actor.category === 'Wali') {
    return sql`exists (
      select 1 from public.parents p where p.id = st.parent_id and p.user_id in (${actor.id}, ${actor.auth_user_id})
    )`;
  }
  return sql`true`;
}

export function isDate(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value) || value.startsWith('0000')) return false;
  const date = new Date(value);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

export function isTime(value: unknown): value is string {
  return typeof value === 'string' && /^(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d)?$/.test(value);
}

export async function readBody(request: Request): Promise<Record<string, unknown> | null> {
  const body = await request.json().catch(() => null);
  return body && typeof body === 'object' && !Array.isArray(body) ? body : null;
}
