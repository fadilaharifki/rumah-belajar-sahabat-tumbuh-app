import { NextResponse } from 'next/server';
import { getSessionClient } from '@/lib/serverAuth';

const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;

export function isId(value: unknown): value is string {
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

export function isMonth(value: unknown): value is string {
  return typeof value === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(value);
}

export async function listGroupMeetings(month: unknown, prepare = false) {
  const client = await getSessionClient();
  if (!client) return signInRequired();

  if (!isMonth(month)) {
    return NextResponse.json({ error: 'Pilih periode yang valid.' }, { status: 400 });
  }
  const targetMonth = `${month}-01`;
  if (prepare) {
    const { error } = await client.rpc('prepare_group_meetings', { target_month: targetMonth });
    if (error) return actionError(error);
  }
  const { data, error } = await client.rpc('list_group_meetings', { target_month: targetMonth });
  if (error) return actionError(error);
  return NextResponse.json({
    data: (data ?? []).map(({ honor_amount: _honor, ...meeting }: Record<string, unknown>) => meeting)
  });
}

export async function createGroupMeeting(body: Record<string, unknown>) {
  const client = await getSessionClient();
  if (!client) return signInRequired();

  const { teacherId, title, date, time, honor, students } = body;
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

export async function updateGroupMeeting(body: Record<string, unknown>) {
  const client = await getSessionClient();
  if (!client) return signInRequired();

  const { id, presentStudents, review, check_in, addStudentId } = body;
  if (!isId(id)) {
    return NextResponse.json({ error: 'Pertemuan tidak valid.' }, { status: 400 });
  }
  if (addStudentId !== undefined) {
    if (!isId(addStudentId)) return NextResponse.json({ error: 'Siswa tidak valid.' }, { status: 400 });
    const { error } = await client.rpc('add_group_meeting_guest', { target_meeting: id, target_student: addStudentId });
    if (error?.code === 'PGRST202') {
      return NextResponse.json({ error: 'Penambahan peserta sesi memerlukan migrasi 31.' }, { status: 503 });
    }
    return error ? actionError(error) : NextResponse.json({ success: true });
  }
  if (isRoster(presentStudents)) {
    if (check_in !== undefined && (typeof check_in !== 'string' || !/^([01]\d|2[0-3]):[0-5]\d$/.test(check_in))) {
      return NextResponse.json({ error: 'Jam check-in tidak valid.' }, { status: 400 });
    }
    const { data, error } = await client.rpc('record_group_attendance', {
      target_meeting: id,
      present_students: presentStudents,
      ...(check_in === undefined ? {} : { check_in_time: check_in })
    });
    if (check_in !== undefined && error?.code === 'PGRST202') {
      return NextResponse.json({
        error: 'Jam check-in kelompok belum tersedia di database. Periksa migrasi 27 lalu coba lagi.'
      }, { status: 503 });
    }
    return error ? actionError(error) : NextResponse.json({ recorded: data });
  }
  if (review && typeof review === 'object') {
    const { attendanceIds, status, notes } = review as Record<string, unknown>;
    if (!isRoster(attendanceIds) || !['Valid', 'NeedRevision', 'Invalid'].includes(String(status)) ||
      (notes !== undefined && (typeof notes !== 'string' || notes.length > 2000)) ||
      (status === 'NeedRevision' && (typeof notes !== 'string' || !notes.trim()))) {
      return NextResponse.json({ error: 'Pilih peserta dan isi catatan jika meminta revisi.' }, { status: 400 });
    }
    const { data, error } = await client.rpc('review_group_evaluations', {
      target_meeting: id, target_attendances: attendanceIds, review_status: status, review_notes: notes ?? null
    });
    if (error?.code === 'PGRST202') {
      return NextResponse.json({ error: 'Approval kelompok memerlukan migrasi 30.' }, { status: 503 });
    }
    return error ? actionError(error) : NextResponse.json({ success: true, updated: data });
  }
  return NextResponse.json({ error: 'Pilih peserta yang hadir atau tindakan evaluasi.' }, { status: 400 });
}

export async function deleteGroupAttendance(id: string, attendanceId?: string) {
  const client = await getSessionClient();
  if (!client) return signInRequired();
  if (!isId(id) || (attendanceId !== undefined && !isId(attendanceId))) {
    return NextResponse.json({ error: 'Pertemuan atau presensi tidak valid.' }, { status: 400 });
  }

  const { data, error } = await client.rpc('delete_group_attendance', {
    target_meeting: id,
    ...(attendanceId ? { target_attendance: attendanceId } : {})
  });
  if (error) {
    if (error.code === 'PGRST202') {
      return NextResponse.json({ error: `Aksi hapus presensi kelompok memerlukan migrasi ${attendanceId ? 29 : 28}.` }, { status: 503 });
    }
    const status = error.code === '42501' ? 403 : error.code === 'P0002' ? 404 : error.code === '22023' ? 409 : 500;
    return NextResponse.json({ error: error.message }, { status });
  }
  return NextResponse.json({ success: true, removed: data,
    message: attendanceId ? 'Check-in siswa berhasil dihapus.' : 'Presensi kelompok berhasil dihapus.' });
}
