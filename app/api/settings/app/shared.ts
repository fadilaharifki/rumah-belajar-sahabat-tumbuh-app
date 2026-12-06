import { handleApiError } from '@/lib/api-response';
import { getActivePermissionProfile } from '@/lib/require-active-permission';

export async function runSettingsRequest(
  action: (profileId: string) => Promise<Response>,
  permission: string | readonly string[] = 'settings:manage',
) {
  const startedAt = performance.now();
  let authorizedAt: number | undefined;
  let response: Response;
  try {
    const access = await getActivePermissionProfile(permission, {
      unauthenticated: 'Sign in again to access application settings.',
      forbidden: 'You do not have permission to manage application settings.',
    });
    authorizedAt = performance.now();
    response = access instanceof Response ? access : await action(access.profileId);
  } catch (error) {
    response = handleApiError(error, {
      context: 'Application settings',
      message: 'The application settings request could not be completed.',
      database: true,
      databaseMessage: 'The database is temporarily unavailable.',
    });
  }
  const finishedAt = performance.now();
  const auth = (authorizedAt ?? finishedAt) - startedAt;
  const actionTime = authorizedAt === undefined ? 0 : finishedAt - authorizedAt;
  response.headers.set('Server-Timing', `auth;dur=${auth.toFixed(1)}, settings;dur=${actionTime.toFixed(1)}`);
  response.headers.set('Cache-Control', 'private, no-store');
  return response;
}
