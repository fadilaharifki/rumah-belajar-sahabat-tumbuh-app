import { apiError, apiSuccess } from '@/lib/api-response';
import { runScheduleRequest, scheduleRpcError } from './permissions';
import { isScheduleId } from './private';

export function listGroupSchedules() {
  return runScheduleRequest('read', async (client) => {
    const { data, error } = await client.rpc('list_weekly_group_schedules');
    return error ? scheduleRpcError(error) : apiSuccess(data);
  });
}

export function listGroupScheduleOptions() {
  return runScheduleRequest('create', async (client) => {
    const { data, error } = await client.rpc('list_schedulable_learning_groups');
    return error ? scheduleRpcError(error) : apiSuccess(data);
  });
}

export function createGroupSchedule(body: Record<string, unknown>) {
  return runScheduleRequest('create', async (client) => {
    const { groupId, weekday, time } = body;
    if (!isScheduleId(groupId) || typeof weekday !== 'number' || !Number.isInteger(weekday) ||
        weekday < 1 || weekday > 7 || typeof time !== 'string' || !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) {
      return apiError('VALIDATION_ERROR', 'Choose a valid group, weekday, and start time.');
    }

    const { data, error } = await client.rpc('create_weekly_group_schedule', {
      target_group: groupId, target_weekday: weekday, target_time: time,
    });
    return error ? scheduleRpcError(error) : apiSuccess({ id: data }, { status: 201 });
  });
}

export function endGroupSchedule(id: string) {
  return runScheduleRequest('delete', async (client) => {
    const { error } = await client.rpc('end_weekly_group_schedule', { target_schedule: id });
    return error ? scheduleRpcError(error) : apiSuccess({ id });
  });
}
