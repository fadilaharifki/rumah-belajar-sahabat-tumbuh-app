import { apiError } from '@/lib/api-response';
import { checkServerPermission, getSessionClient } from '@/lib/serverAuth';

export async function requireUserManagementAccess(): Promise<Response | undefined> {
  const client = await getSessionClient();
  const { data: auth } = await client?.auth.getUser() ?? {};
  if (!client || !auth?.user) {
    return apiError('UNAUTHENTICATED', 'Sign in again to access user management.');
  }

  const { data: profile, error } = await client
    .from('users')
    .select('role_id, status')
    .eq('auth_user_id', auth.user.id)
    .maybeSingle();
  if (error) throw error;

  if (
    profile?.status !== 'Aktif' ||
    !profile.role_id ||
    !(await checkServerPermission(profile.role_id, 'roles:manage', client))
  ) {
    return apiError('FORBIDDEN', 'You do not have permission to manage users.');
  }
}
