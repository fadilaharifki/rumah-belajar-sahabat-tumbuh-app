import { NextResponse } from 'next/server';
import { getSessionClient } from '@/lib/serverAuth';

const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
const isId = (value: unknown): value is string => typeof value === 'string' && uuid.test(value);

function signInRequired() {
  return NextResponse.json({ error: 'Silakan masuk kembali untuk mengakses jadwal kelompok.' }, { status: 401 });
}

function actionError(error: { code: string; message: string }) {
  const status = error.code === '42501' ? 403 : error.code === '23505' ? 409 : error.code === 'P0002' ? 404 : 400;
  const message = status === 409 ? 'Guru sudah memiliki jadwal kelompok pada hari dan jam tersebut.' : error.message;
  return NextResponse.json({ error: message }, { status });
}

export async function listGroupSchedules() {
  const client = await getSessionClient();
  if (!client) return signInRequired();
  const { data, error } = await client.rpc('list_weekly_group_schedules');
  return error ? actionError(error) : NextResponse.json({ data });
}

export async function createGroupSchedule(body: Record<string, unknown>) {
  const client = await getSessionClient();
  if (!client) return signInRequired();
  const { teacherId, title, weekday, time, honor, students } = body;
  if (
    !isId(teacherId) || typeof title !== 'string' || !title.trim() || title.trim().length > 100 ||
    typeof weekday !== 'number' || !Number.isInteger(weekday) || weekday < 1 || weekday > 7 ||
    typeof time !== 'string' || !/^([01]\d|2[0-3]):[0-5]\d$/.test(time) ||
    typeof honor !== 'number' || !Number.isFinite(honor) || honor < 0 || honor > 9999999999.99 ||
    !/^\d+(?:\.\d{1,2})?$/.test(String(honor)) ||
    !Array.isArray(students) || !students.every(isId) || new Set(students).size !== students.length || students.length < 2
  ) {
    return NextResponse.json({ error: 'Lengkapi nama kelas, guru, hari, jam, honor, dan minimal dua siswa.' }, { status: 400 });
  }

  const { data, error } = await client.rpc('create_weekly_group_schedule', {
    target_teacher: teacherId, meeting_title: title, target_weekday: weekday, target_time: time,
    amount: honor, roster: students
  });
  return error ? actionError(error) : NextResponse.json({ id: data }, { status: 201 });
}

export async function endGroupSchedule(id: string) {
  const client = await getSessionClient();
  if (!client) return signInRequired();
  if (!isId(id)) return NextResponse.json({ error: 'Jadwal kelompok tidak valid.' }, { status: 400 });
  const { error } = await client.rpc('end_weekly_group_schedule', { target_schedule: id });
  return error ? actionError(error) : NextResponse.json({ success: true });
}
