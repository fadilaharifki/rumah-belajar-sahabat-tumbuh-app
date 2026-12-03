import { requireActivePermission } from '@/lib/require-active-permission';

export function requireUserManagementAccess() {
  return requireActivePermission('roles:manage', {
    unauthenticated: 'Sign in again to access user management.',
    forbidden: 'You do not have permission to manage users.',
  });
}
