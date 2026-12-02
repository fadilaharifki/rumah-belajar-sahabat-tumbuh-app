import { sql } from 'drizzle-orm';
import { apiError, handleApiError } from '@/lib/api-response';
import { getDatabase } from '@/lib/database';
import { checkServerPermission, getSessionClient } from '@/lib/serverAuth';

export const uuidPattern = /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i;
export const waliRoleId = '33333333-3333-3333-3333-000000000003';
type Permission = 'students:read' | 'students:create' | 'students:update' | 'students:delete' | 'rates';
type Scope = { waliUserId: string | null };

export async function runStudentRequest(context: string, permission: Permission | null, action: (scope: Scope) => Promise<Response>) {
  try {
    const client = await getSessionClient();
    const { data: auth } = await client?.auth.getUser() ?? {};
    if (!client || !auth?.user) {
      return apiError('UNAUTHENTICATED', 'Sign in again to access student data.');
    }
    const { data: profile, error } = await client.from('users')
      .select('id, role_id, category, status')
      .eq('auth_user_id', auth.user.id).maybeSingle();
    if (error) throw error;
    if (profile?.status !== 'Aktif') return apiError('FORBIDDEN', 'An active account is required to access student data.');

    if (permission === 'rates') {
      const { data: allowed, error: permissionError } = await client.rpc('can_manage_session_honor');
      if (permissionError) throw permissionError;
      if (!allowed) return apiError('FORBIDDEN', 'You do not have permission to access student rates.');
    } else if (permission && (!profile.role_id || !(await checkServerPermission(profile.role_id, permission, client)))) {
      return apiError('FORBIDDEN', 'You do not have permission to access student data.');
    }
    if (!process.env.DATABASE_URL) return apiError('DATABASE_UNAVAILABLE', 'The database connection is not configured.');
    return await action({ waliUserId: profile.category === 'Wali' || profile.role_id === waliRoleId ? profile.id : null });
  } catch (error) {
    return handleApiError(error, {
      context,
      database: true,
      message: 'The student request could not be completed.',
      databaseMessage: 'The database is temporarily unavailable. Try again shortly.',
      conflictMessage: permission === 'rates'
        ? 'A rate already exists for this teacher and effective date.'
        : 'The student change conflicts with existing data.',
    });
  }
}

export function parentScope(waliUserId: string | null) {
  return waliUserId ? sql`and p.user_id = ${waliUserId}` : sql.empty();
}

export const studentFields = sql`
  s.id, s.name, coalesce(nullif(s.nickname, ''), split_part(s.name, ' ', 1)) as nickname,
  s.grade, s.parent_id, coalesce(p.name, 'No guardian assigned') as parent_name,
  coalesce(nullif(p.phone, ''), '-') as parent_phone,
  coalesce(nullif(p.email, ''), '-') as parent_email, s.status::text as status,
  (s.is_deleted or s.deleted_at is not null) as is_deleted, s.deleted_at::text,
  coalesce(nullif(s.notes, ''), '-') as notes, coalesce(s.avatar_url, '') as avatar_url
`;

export async function readStudentInput(request: Request) {
  const body: unknown = await request.json().catch(() => null);
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return apiError('VALIDATION_ERROR', 'The request body must be a JSON object.');
  }
  const input = body as Record<string, unknown>;
  const { name, nickname, grade, parent_id, status, notes, avatar_url, new_parent_name, new_parent_phone, restore, is_deleted } = input;
  for (const [key, max] of [['name', 255], ['nickname', 100], ['grade', 100], ['new_parent_name', 255], ['new_parent_phone', 50]] as const) {
    const value = input[key];
    if (value !== undefined && (typeof value !== 'string' || value.length > max)) {
      return apiError('VALIDATION_ERROR', `Invalid value for ${key}.`);
    }
  }
  if (parent_id !== undefined && (typeof parent_id !== 'string' || !uuidPattern.test(parent_id))) {
    return apiError('VALIDATION_ERROR', 'Invalid guardian ID.');
  }
  if (status !== undefined && status !== 'active' && status !== 'inactive') {
    return apiError('VALIDATION_ERROR', 'Invalid student status.');
  }
  if ((notes !== undefined && typeof notes !== 'string') ||
      (avatar_url !== undefined && typeof avatar_url !== 'string') ||
      (restore !== undefined && typeof restore !== 'boolean') ||
      (is_deleted !== undefined && typeof is_deleted !== 'boolean')) {
    return apiError('VALIDATION_ERROR', 'Check the student details.');
  }
  return {
    name: (name as string | undefined)?.trim(),
    nickname: (nickname as string | undefined)?.trim(),
    grade: (grade as string | undefined)?.trim(),
    parentId: parent_id,
    status,
    notes,
    avatarUrl: avatar_url,
    newParentName: (new_parent_name as string | undefined)?.trim(),
    newParentPhone: (new_parent_phone as string | undefined)?.trim(),
    restore,
    isDeleted: is_deleted,
  };
}

export async function archiveStudents(ids: string[], waliUserId: string | null) {
  return getDatabase().execute<{ id: string }>(sql`
    update public.students s
    set is_deleted = true, deleted_at = coalesce(s.deleted_at, now()), status = 'inactive'
    where s.id = any(${'{' + ids.join(',') + '}'}::uuid[])
      ${waliUserId ? sql`and exists (
        select 1 from public.parents p where p.id = s.parent_id and p.user_id = ${waliUserId}
      )` : sql.empty()}
    returning s.id
  `);
}
