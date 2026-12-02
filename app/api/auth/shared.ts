import type { User } from '@supabase/supabase-js';
import { sql, type SQL } from 'drizzle-orm';
import { apiError, handleApiError } from '@/lib/api-response';
import { getDatabase } from '@/lib/database';
import type { UserProfile } from '@/stores/useAuthStore';

type Tx = Parameters<Parameters<ReturnType<typeof getDatabase>['transaction']>[0]>[0];
type Profile = {
  id: string; email: string; full_name: string; phone: string | null; avatar_url: string | null;
  status: string; category: string; role_id: string | null; role_name: string | null;
  teacher_id: string | null; parent_id: string | null; permissions: string[];
};

export function authException(error: unknown) {
  return handleApiError(error, {
    context: 'Auth request failed',
    message: 'The account request could not be completed.',
    database: true,
    databaseMessage: 'The database is temporarily unavailable.',
    conflictMessage: 'The profile conflicts with an existing account.',
  });
}

export function authServiceError(error: { status?: number; code?: string }, fallback: string) {
  if (error.status === 429) return apiError('RATE_LIMITED', 'Too many attempts. Try again shortly.');
  if (error.code === 'email_exists' || error.code === 'user_already_exists') return apiError('CONFLICT', 'This email is already in use.');
  if (['session_not_found', 'session_expired', 'bad_jwt', 'refresh_token_not_found', 'refresh_token_already_used'].includes(error.code ?? '') ||
      error.status === 401 || error.status === 403) {
    return apiError('UNAUTHENTICATED', 'Sign in again to continue.');
  }
  if (!error.status || error.status >= 500) return apiError('DATABASE_UNAVAILABLE', 'The authentication service is temporarily unavailable.');
  return apiError('VALIDATION_ERROR', fallback);
}

type ProfileChanges = { full_name?: string; phone?: string; avatar_url?: string; email?: string };

export async function updateProfile(tx: Tx, id: string, changes: ProfileChanges) {
  const { full_name, phone, avatar_url, email } = changes;
  const assignments = (nameColumn: string, avatarColumn: string): SQL[] => {
    const fields: SQL[] = [];
    if (full_name !== undefined) fields.push(sql`${sql.identifier(nameColumn)} = ${full_name}`);
    if (phone !== undefined) fields.push(sql`phone = ${phone}`);
    if (avatar_url !== undefined) fields.push(sql`${sql.identifier(avatarColumn)} = ${avatar_url}`);
    if (email !== undefined) fields.push(sql`email = ${email}`);
    return fields;
  };
  for (const table of ['users', 'teachers', 'staff', 'parents']) {
    const fields = assignments(table === 'users' ? 'full_name' : 'name', table === 'teachers' ? 'photo_url' : 'avatar_url');
    if (!fields.length) continue;
    const key = table === 'users' ? 'id' : 'user_id';
    await tx.execute(sql`
      update public.${sql.identifier(table)} set ${sql.join(fields, sql`, `)}
      where ${sql.identifier(key)} = ${id}
    `);
  }
}

export function withAuthProfile(
  user: User,
  handle: (profile: Profile, tx: Tx) => Promise<Response>,
  { linkLegacy = false, lock = false } = {},
) {
  if (!process.env.DATABASE_URL) return apiError('DATABASE_UNAVAILABLE', 'The database connection is not configured.');
  return getDatabase().transaction(async (tx) => {
    const email = user.email_confirmed_at ? user.email?.toLowerCase() : undefined;
    if (linkLegacy && email) {
      await tx.execute(sql`
        update public.users set auth_user_id = ${user.id}
        where auth_user_id is null and status = 'Aktif' and lower(email) = ${email}
          and not exists (select 1 from public.users where auth_user_id = ${user.id})
      `);
    }
    const [profile] = await tx.execute<Profile>(sql`
      select u.id, u.email, u.full_name, u.phone, u.avatar_url, u.category, u.status,
        u.role_id, r.name as role_name,
        (select id from public.teachers where user_id = u.id order by id limit 1) as teacher_id,
        (select id from public.parents where user_id = u.id order by id limit 1) as parent_id,
        array(select permission_key from public.role_permissions where role_id = u.role_id order by permission_key) as permissions
      from public.users u left join public.roles r on r.id = u.role_id
      where u.auth_user_id = ${user.id}
      ${lock ? sql`for update of u` : sql.empty()}
    `);
    if (!profile || profile.status !== 'Aktif') return apiError('FORBIDDEN', 'An active account is required.');
    if (email && email !== profile.email) {
      await updateProfile(tx, profile.id, { email });
      profile.email = email;
    }
    return handle(profile, tx);
  });
}

export function authPayload(user: User, profile: Profile) {
  const role = profile.category === 'Pemilik' || profile.role_id === '11111111-1111-1111-1111-000000000001' ? 'admin'
    : profile.category === 'Staff' ? 'staff' : profile.category === 'Wali' ? 'parent' : 'teacher';
  const account: UserProfile = {
    id: user.id,
    email: user.email ?? profile.email,
    full_name: profile.full_name || user.email || 'User',
    role,
    role_id: profile.role_id ?? undefined,
    role_name: profile.role_name ?? undefined,
    teacher_id: profile.teacher_id ?? undefined,
    parent_id: profile.parent_id ?? undefined,
    avatar_url: profile.avatar_url ?? '',
    phone: profile.phone ?? '',
  };
  return { user: account, permissions: profile.permissions };
}
