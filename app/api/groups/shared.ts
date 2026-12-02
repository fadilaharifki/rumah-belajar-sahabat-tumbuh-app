import { apiError, handleApiError } from '@/lib/api-response';
import { getSessionClient } from '@/lib/serverAuth';

const uuidPattern = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
export const isGroupId = (value: unknown): value is string => typeof value === 'string' && uuidPattern.test(value);

type GroupAction = 'read' | 'create' | 'update' | 'soft_delete';
type SessionClient = NonNullable<Awaited<ReturnType<typeof getSessionClient>>>;

function groupRequestException(error: unknown, context: string) {
  return handleApiError(error, {
    context,
    message: 'The group request could not be completed.',
    database: true,
    databaseMessage: 'The database is temporarily unavailable. Try again shortly.',
    conflictMessage: 'The group change conflicts with existing data.',
  });
}

export async function runGroupRequest(
  context: string,
  action: GroupAction,
  handler: (client: SessionClient) => Promise<Response>,
) {
  try {
    const client = await getSessionClient();
    if (!client) return apiError('UNAUTHENTICATED', 'Sign in again to access groups.');

    const permission = await client.rpc('has_schedule_permission', { access_scope: 'kelompok', action });
    if (permission.error) return groupRpcError(permission.error, context);
    if (permission.data !== true) return apiError('FORBIDDEN', 'You do not have permission to access groups.');
    return await handler(client);
  } catch (error) {
    return groupRequestException(error, context);
  }
}

export function groupRpcError(error: { code: string }, context: string) {
  switch (error.code) {
    case 'PGRST301':
    case 'PGRST303':
      return apiError('UNAUTHENTICATED', 'Sign in again to access groups.');
    case '42501':
      return apiError('FORBIDDEN', 'You do not have permission to perform this group action.');
    case 'P0002':
      return apiError('NOT_FOUND', 'The group or student was not found.');
    case '22023':
    case '22007':
    case '22008':
    case '22P02':
      return apiError('VALIDATION_ERROR', 'Check the selected group, teachers, students, and dates.');
    case 'PGRST202':
      return apiError('DATABASE_UNAVAILABLE', 'The database function required to manage groups is unavailable.');
    default:
      return groupRequestException(error, context);
  }
}
