import { apiError, handleApiError } from '@/lib/api-response';
import { getSessionClient } from '@/lib/serverAuth';

type Action = 'read' | 'create' | 'update' | 'delete';
type SessionClient = NonNullable<Awaited<ReturnType<typeof getSessionClient>>>;

export async function runScheduleRequest(
  action: Action,
  handler: (client: SessionClient, userId: string) => Promise<Response>,
  { allowAttendance = false } = {},
) {
  try {
    const client = await getSessionClient();
    if (!client) return apiError('UNAUTHENTICATED', 'Sign in again to access schedules.');

    const { data: { user }, error } = await client.auth.getUser();
    if (error && error.status && error.status >= 500) {
      return apiError('DATABASE_UNAVAILABLE', 'The authentication service is temporarily unavailable.');
    }
    if (!user) return apiError('UNAUTHENTICATED', 'Sign in again to access schedules.');

    const permission = await client.rpc('has_schedule_permission', { access_scope: 'schedules', action });
    if (permission.error) return scheduleRpcError(permission.error);
    if (permission.data === true) return await handler(client, user.id);

    if (allowAttendance && action === 'read') {
      const attendance = await client.rpc('has_schedule_permission', { access_scope: 'attendance', action });
      if (attendance.error) return scheduleRpcError(attendance.error);
      if (attendance.data === true) return await handler(client, user.id);
    }
    return apiError('FORBIDDEN', 'You do not have permission to access schedules.');
  } catch (error) {
    return scheduleException(error);
  }
}

function scheduleException(error: unknown) {
  return handleApiError(error, {
    context: 'Schedule request failed',
    message: 'The schedule request could not be completed.',
    database: true,
    databaseMessage: 'The database is temporarily unavailable.',
    conflictMessage: 'The schedule change conflicts with existing data.',
  });
}

export function scheduleRpcError(error: { code: string }) {
  switch (error.code) {
    case 'PGRST301':
    case 'PGRST303':
      return apiError('UNAUTHENTICATED', 'Sign in again to access schedules.');
    case '42501':
      return apiError('FORBIDDEN', 'You do not have permission to perform this schedule action.');
    case '23505':
      return apiError('CONFLICT', 'The teacher already has a group schedule at this day and time.');
    case 'P0002':
      return apiError('NOT_FOUND', 'The group or schedule was not found.');
    case '22023':
    case '22007':
    case '22008':
    case '22P02':
      return apiError('VALIDATION_ERROR', 'Check the selected group, day, and start time.');
    case 'PGRST202':
      return apiError('DATABASE_UNAVAILABLE', 'The database function required to manage schedules is unavailable.');
    default:
      return scheduleException(error);
  }
}
