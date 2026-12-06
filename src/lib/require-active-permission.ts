import { apiError } from '@/lib/api-response';
import { checkServerPermission, getSessionClient } from '@/lib/serverAuth';

type PermissionMessages = { unauthenticated: string; forbidden: string };

export async function requireActivePermission(permission: string, messages: PermissionMessages) {
  const result = await getActivePermissionProfile(permission, messages);
  return result instanceof Response ? result : undefined;
}

export async function getActivePermissionProfile(
  permission: string | readonly string[],
  messages: PermissionMessages,
) {
  const client = await getSessionClient();
  const { data: auth } = await client?.auth.getUser() ?? {};
  if (!client || !auth?.user) {
    return apiError('UNAUTHENTICATED', messages.unauthenticated);
  }

  const { data: profile, error } = await client
    .from('users')
    .select('id, role_id, status')
    .eq('auth_user_id', auth.user.id)
    .maybeSingle();
  if (error) throw error;

  if (profile?.status !== 'Aktif' || !profile.role_id) {
    return apiError('FORBIDDEN', messages.forbidden);
  }

  const roleId = profile.role_id;
  const permissions = typeof permission === 'string' ? [permission] : permission;
  const granted = await Promise.all(permissions.map((key) => checkServerPermission(roleId, key, client)));
  if (!granted.every(Boolean)) {
    return apiError('FORBIDDEN', messages.forbidden);
  }
  return { profileId: profile.id };
}
