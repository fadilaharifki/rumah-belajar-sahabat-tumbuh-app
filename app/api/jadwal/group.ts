import { NextResponse } from 'next/server';
import { requireSchedulePermission } from './permissions';

const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
export const isGroupId = (value: unknown): value is string => typeof value === 'string' && uuid.test(value);

export function groupActionError(error: { code: string; message: string }) {
  const status = error.code === '42501' ? 403 : error.code === '23505' ? 409 : error.code === 'P0002' ? 404
    : error.code === 'PGRST202' ? 503 : 400;
  const message = status === 409 ? 'Guru sudah memiliki jadwal kelompok pada hari dan jam tersebut.'
    : status === 503 ? 'Fitur kelompok memerlukan migrasi 33.' : error.message;
  return NextResponse.json({ error: message }, { status });
}

export async function listGroupSchedules() {
  const client = await requireSchedulePermission('jadwal', 'read');
  if (client instanceof NextResponse) return client;
  const { data, error } = await client.rpc('list_weekly_group_schedules');
  return error ? groupActionError(error) : NextResponse.json({ data });
}

export async function listGroupScheduleOptions() {
  const client = await requireSchedulePermission('jadwal', 'create');
  if (client instanceof NextResponse) return client;
  const { data, error } = await client.rpc('list_schedulable_learning_groups');
  return error ? groupActionError(error) : NextResponse.json({ data });
}

export async function createGroupSchedule(body: Record<string, unknown>) {
  const client = await requireSchedulePermission('jadwal', 'create');
  if (client instanceof NextResponse) return client;
  const { groupId, weekday, time } = body;
  if (!isGroupId(groupId) || typeof weekday !== 'number' || !Number.isInteger(weekday) ||
      weekday < 1 || weekday > 7 || typeof time !== 'string' || !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) {
    return NextResponse.json({ error: 'Pilih kelompok, hari, dan jam mulai yang valid.' }, { status: 400 });
  }

  const { data, error } = await client.rpc('create_weekly_group_schedule', {
    target_group: groupId, target_weekday: weekday, target_time: time
  });
  return error ? groupActionError(error) : NextResponse.json({ id: data }, { status: 201 });
}

export async function endGroupSchedule(id: string) {
  const client = await requireSchedulePermission('jadwal', 'delete');
  if (client instanceof NextResponse) return client;
  if (!isGroupId(id)) return NextResponse.json({ error: 'Jadwal kelompok tidak valid.' }, { status: 400 });
  const { error } = await client.rpc('end_weekly_group_schedule', { target_schedule: id });
  return error ? groupActionError(error) : NextResponse.json({ success: true });
}
