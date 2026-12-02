import { apiError, apiSuccess } from '@/lib/api-response';
import { isGroupId } from '../../jadwal/group';
import { groupRpcError, runGroupRequest } from '../shared';

type GroupParams = { params: Promise<{ id: string }> };

function isDate(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value) || value.startsWith('0000')) return false;
  const date = new Date(value);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

export async function PATCH(request: Request, { params }: GroupParams) {
  const context = 'PATCH /api/groups/[id]';
  return runGroupRequest(context, 'update', async (client) => {
    const { id } = await params;
    const { action, studentId, startDate, destinationId } = await request.json().catch(() => null) ?? {};
    if (!isGroupId(id) || !isGroupId(studentId) || !isDate(startDate) ||
        (action !== 'add' && action !== 'remove' && action !== 'move') ||
        (action === 'move'
          ? !isGroupId(destinationId) || destinationId.toLowerCase() === id.toLowerCase()
          : destinationId !== undefined)) {
      return apiError('VALIDATION_ERROR', 'Check the student, group, and effective date.');
    }
    const { error } = await client.rpc('change_learning_group_member', {
      target_group: id, target_student: studentId, member_action: action,
      start_date: startDate, destination_group: destinationId ?? null,
    });
    return error ? groupRpcError(error, context) : apiSuccess({ id });
  });
}

export async function DELETE(_request: Request, { params }: GroupParams) {
  const context = 'DELETE /api/groups/[id]';
  return runGroupRequest(context, 'soft_delete', async (client) => {
    const { id } = await params;
    if (!isGroupId(id)) return apiError('VALIDATION_ERROR', 'Invalid group ID.');
    const { error } = await client.rpc('archive_learning_group', { target_group: id });
    return error ? groupRpcError(error, context) : apiSuccess({ id });
  });
}
