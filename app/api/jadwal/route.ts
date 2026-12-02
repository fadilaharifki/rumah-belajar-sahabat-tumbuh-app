import { NextResponse } from 'next/server';
import { requireSchedulePermission } from './permissions';
import { createGroupSchedule, listGroupSchedules, listGroupScheduleOptions } from './group';

const isSupabaseConfigured = Boolean(
  process.env.NEXT_PUBLIC_SUPABASE_URL &&
  !process.env.NEXT_PUBLIC_SUPABASE_URL.includes('placeholder')
);

export async function GET(request: Request) {
  const query = new URL(request.url).searchParams;
  const category = query.get('category') ?? 'private';
  if (category === 'group') {
    return query.get('view') === 'options' ? listGroupScheduleOptions() : listGroupSchedules();
  }
  if (category !== 'private') {
    return NextResponse.json({ error: 'Kategori jadwal tidak valid.' }, { status: 400 });
  }

  if (!isSupabaseConfigured) {
    return NextResponse.json({ data: [], source: 'mock' });
  }

  const client = await requireSchedulePermission('jadwal', 'read', { allowPresensi: true });
  if (client instanceof NextResponse) return client;

  try {
    let data: any = null;
    let queryErr: any = null;

    const jRes1 = await client
      .from('schedules')
      .select('*, teachers(id, name, photo_url, phone, users!user_id(avatar_url)), students!fk_schedules_student(id, name, grade, avatar_url, status, is_deleted, deleted_at)')
      .eq('category', 'private')
      .order('start_time', { ascending: true });

    if (!jRes1.error && jRes1.data) {
      data = jRes1.data;
    } else {
      const jRes2 = await client
        .from('schedules')
        .select('*, teachers(id, name, photo_url, phone), students!fk_schedules_student(id, name, grade, avatar_url, status, is_deleted, deleted_at)')
        .eq('category', 'private')
        .order('start_time', { ascending: true });
      data = jRes2.data;
      queryErr = jRes2.error;
    }

    if (queryErr) {
      return NextResponse.json({ data: [], source: 'error', error: queryErr.message }, { status: 400 });
    }

    // Filter out schedules if student is soft-deleted or nonaktif
    const activeSchedules = (data || []).filter((s: any) => {
      if (s.students) {
        if (s.students.is_deleted || s.students.deleted_at) return false;
        if (s.students.status === 'inactive') return false;
      }
      return true;
    });

    const formatted = activeSchedules.map((s: any) => ({
      id: s.id,
      teacher_id: s.teacher_id,
      teacher_name: s.teachers?.name || 'Guru Pengajar',
      teacher_photo: s.teachers?.photo_url || s.teachers?.users?.avatar_url || '',
      teacher_phone: s.teachers?.phone || '',
      student_id: s.student_id,
      student_name: s.students?.name || 'Siswa Bimbingan',
      student_grade: s.students?.grade || 'SD',
      student_avatar: s.students?.avatar_url || '',
      day_of_week: s.day_of_week,
      start_time: s.start_time ? s.start_time.substring(0, 5) : '14:00',
      end_time: s.end_time ? s.end_time.substring(0, 5) : '15:00',
      room: s.room || 'Ruang Utama',
      status: s.status || 'Aktif'
    }));

    return NextResponse.json({ data: formatted, source: 'supabase' });
  } catch (err: any) {
    return NextResponse.json({ data: [], source: 'error', error: err.message }, { status: 500 });
  }
}

// POST /api/jadwal - Add a new teaching schedule
export async function POST(request: Request) {
  try {
    const body = await request.json().catch(() => null);
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      return NextResponse.json({ success: false, error: 'Data jadwal tidak valid.' }, { status: 400 });
    }
    const category = body.category === undefined ? 'private' : body.category;
    if (category === 'group') return await createGroupSchedule(body);
    if (category !== 'private') {
      return NextResponse.json({ success: false, error: 'Kategori jadwal tidak valid.' }, { status: 400 });
    }

    const { teacher_id, student_id, day_of_week, start_time, end_time, room, status } = body;

    if (!teacher_id || !student_id || !day_of_week || !start_time || !end_time) {
      return NextResponse.json(
        { success: false, error: 'Guru, Siswa, Hari, dan Jam Ngajar wajib diisi!' },
        { status: 400 }
      );
    }

    const newSchedule = {
      category: 'private',
      teacher_id,
      student_id,
      day_of_week,
      start_time,
      end_time,
      room: room || 'Ruang Utama',
      status: status || 'Aktif'
    };

    if (isSupabaseConfigured) {
      const client = await requireSchedulePermission('jadwal', 'create');
      if (client instanceof NextResponse) return client;

      let data: any = null;
      const insRes1 = await client
        .from('schedules')
        .insert([newSchedule])
        .select('*, teachers(id, name, photo_url, phone, users!user_id(avatar_url)), students!fk_schedules_student(id, name, grade, avatar_url)')
        .maybeSingle();

      if (!insRes1.error && insRes1.data) {
        data = insRes1.data;
      } else {
        const insRes2 = await client
          .from('schedules')
          .insert([newSchedule])
          .select('*, teachers(id, name, photo_url, phone), students!fk_schedules_student(id, name, grade, avatar_url)')
          .single();
        if (insRes2.error) throw insRes2.error;
        data = insRes2.data;
      }

      return NextResponse.json({
        success: true,
        data: {
          id: data.id,
          teacher_id: data.teacher_id,
          teacher_name: data.teachers?.name || 'Guru Pengajar',
          teacher_photo: data.teachers?.photo_url || data.teachers?.users?.avatar_url || '',
          student_id: data.student_id,
          student_name: data.students?.name || 'Siswa Bimbingan',
          student_grade: data.students?.grade || 'SD',
          student_avatar: data.students?.avatar_url || '',
          day_of_week: data.day_of_week,
          start_time: data.start_time ? data.start_time.substring(0, 5) : start_time,
          end_time: data.end_time ? data.end_time.substring(0, 5) : end_time,
          room: data.room || 'Ruang Utama',
          status: data.status || 'Aktif'
        },
        message: 'Jadwal ngajar baru berhasil ditambahkan!'
      });
    }

    const mockSchedule = {
      id: `sch-${Date.now()}`,
      teacher_id,
      teacher_name: 'Guru Pengajar',
      student_id,
      student_name: 'Siswa Bimbingan',
      day_of_week,
      start_time,
      end_time,
      room: room || 'Ruang Utama',
      status: status || 'Aktif'
    };

    return NextResponse.json({ success: true, data: mockSchedule, note: 'Mock mode' });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}
