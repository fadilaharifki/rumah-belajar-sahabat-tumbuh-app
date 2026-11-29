import { NextResponse } from 'next/server';
import { getSessionClient } from '@/lib/serverAuth';

const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;

function isId(value: unknown): value is string {
  return typeof value === 'string' && uuid.test(value);
}

function isRoster(value: unknown): value is string[] {
  return Array.isArray(value) && value.length > 0 && value.every(isId);
}

function actionError(error: { code: string; message: string }) {
  const status = error.code === '42501' ? 403 : error.code === '23505' ? 409 : 400;
  const message = status === 409 ? 'Guru sudah memiliki pertemuan kelompok pada tanggal dan jam ini.' : error.message;
  return NextResponse.json({ error: message }, { status });
}

function signInRequired() {
  return NextResponse.json({ error: 'Silakan masuk kembali untuk mengakses pertemuan kelompok.' }, { status: 401 });
}

export async function GET(request: Request) {
  const client = await getSessionClient();
  if (!client) return signInRequired();

  const month = new URL(request.url).searchParams.get('month');
  if (!month || !/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) {
    return NextResponse.json({ error: 'Pilih periode yang valid.' }, { status: 400 });
  }
  const { data, error } = await client.rpc('list_group_meetings', { target_month: `${month}-01` });
  return error ? actionError(error) : NextResponse.json({ data });
}

export async function POST(request: Request) {
  const client = await getSessionClient();
  if (!client) return signInRequired();

  const body = await request.json().catch(() => null);
  const { teacherId, title, date, time, honor, students } = body ?? {};
  if (
    !isId(teacherId) || typeof title !== 'string' || !title.trim() || title.trim().length > 100 ||
    typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date) ||
    typeof time !== 'string' || !/^([01]\d|2[0-3]):[0-5]\d$/.test(time) ||
    typeof honor !== 'number' || !Number.isFinite(honor) || honor < 0 || honor > 9999999999.99 ||
    !/^\d+(?:\.\d{1,2})?$/.test(String(honor)) || !isRoster(students) || students.length < 2
  ) {
    return NextResponse.json({ error: 'Lengkapi nama kelas, guru, waktu, honor, dan minimal dua siswa.' }, { status: 400 });
  }
  const { data, error } = await client.rpc('create_group_meeting', {
    target_teacher: teacherId, meeting_title: title, target_date: date, target_time: time,
    amount: honor, roster: students
  });
  return error ? actionError(error) : NextResponse.json({ id: data }, { status: 201 });
}

export async function PATCH(request: Request) {
  const client = await getSessionClient();
  if (!client) return signInRequired();

  const { id, presentStudents, approve } = (await request.json().catch(() => null)) ?? {};
  if (!isId(id)) {
    return NextResponse.json({ error: 'Pertemuan tidak valid.' }, { status: 400 });
  }
  if (isRoster(presentStudents)) {
    const { data, error } = await client.rpc('record_group_attendance', { target_meeting: id, present_students: presentStudents });
    return error ? actionError(error) : NextResponse.json({ recorded: data });
  }
  if (typeof approve === 'boolean') {
    const { error } = await client.rpc('set_group_meeting_approval', { target_meeting: id, approve });
    return error ? actionError(error) : NextResponse.json({ success: true });
  }
  return NextResponse.json({ error: 'Pilih peserta yang hadir atau tindakan persetujuan.' }, { status: 400 });
}
