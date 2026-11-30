import { NextResponse } from 'next/server';
import { supabase } from '@/lib/supabaseClient';
import { getSessionClient } from '@/lib/serverAuth';

interface GroupMeetingHonor {
  id: string;
  title: string;
  meeting_date: string;
  start_time: string;
  approved_at: string | null;
  honor_amount: number | null;
  students: { attendance_id: string | null }[];
}

const isSupabaseConfigured = Boolean(
  process.env.NEXT_PUBLIC_SUPABASE_URL &&
  !process.env.NEXT_PUBLIC_SUPABASE_URL.includes('placeholder')
);

// GET /api/guru/[id]/detail?month=YYYY-MM - Fetch teacher attendance, schedules, assigned students, & payroll details
export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const { searchParams } = new URL(request.url);
    const month = searchParams.get('month') || new Date().toISOString().slice(0, 7);

    if (!isSupabaseConfigured) {
      return NextResponse.json({
        attendance: [],
        schedules: [],
        students: [],
        payroll: null,
        source: 'mock'
      });
    }

    // 1. Fetch teacher details to confirm rate
    let teacher: any = null;
    const tRes1 = await supabase
      .from('teachers')
      .select('*, users!user_id(status, avatar_url)')
      .eq('id', id)
      .maybeSingle();

    if (!tRes1.error && tRes1.data) {
      teacher = tRes1.data;
    } else {
      const tRes2 = await supabase
        .from('teachers')
        .select('*, users(status, avatar_url)')
        .eq('id', id)
        .maybeSingle();

      if (!tRes2.error && tRes2.data) {
        teacher = tRes2.data;
      } else {
        const tRes3 = await supabase
          .from('teachers')
          .select('*')
          .eq('id', id)
          .maybeSingle();

        teacher = tRes3.data;
      }
    }

    if (!teacher) {
      return NextResponse.json({ error: 'Guru tidak ditemukan' }, { status: 404 });
    }

    // 2. Fetch Attendance Records for this teacher using SQL join
    const { data: attendanceData } = await supabase
      .from('attendance_records')
      .select('*, students(name)')
      .eq('teacher_id', id)
      .order('date', { ascending: false });

    const attendanceList = (attendanceData || []).map((att: any) => ({
      id: att.id,
      date: att.date,
      student_name: att.students?.name || 'Siswa Bimbingan',
      check_in: att.check_in,
      check_out: att.check_out || '-',
      duration_minutes: att.duration_minutes || 60,
      status: att.status || 'CheckIn',
      approval_notes: att.approval_notes || null,
      honor_amount: att.honor_amount ?? null,
      group_meeting_id: att.group_meeting_id ?? null
    }));

    // Filter attendance by requested month
    const monthAttendance = attendanceList.filter((att: any) =>
      att.date.startsWith(month)
    );

    // 3. Fetch Schedules for this teacher via SQL join
    const { data: schedulesData, error: schedulesError } = await supabase
      .from('schedules')
      .select('*, students!fk_schedules_student(*, parents(name, phone, email))')
      .eq('category', 'private')
      .eq('teacher_id', id)
      .order('start_time');
    if (schedulesError) throw schedulesError;

    const activeSchedulesData = (schedulesData || []).filter((sch: any) => {
      if (sch.students) {
        if (sch.students.is_deleted || sch.students.deleted_at) return false;
        if (sch.students.status === 'Nonaktif') return false;
      }
      return true;
    });

    const formattedSchedules = activeSchedulesData.map((sch: any) => ({
      id: sch.id,
      teacher_id: sch.teacher_id,
      teacher_name: teacher.name,
      teacher_photo: teacher.photo_url || teacher.users?.avatar_url || '',
      student_id: sch.student_id,
      student_name: sch.students?.name || 'Siswa Bimbingan',
      student_grade: sch.students?.grade || 'SD',
      student_avatar: sch.students?.avatar_url || '',
      day_of_week: sch.day_of_week,
      start_time: sch.start_time ? sch.start_time.substring(0, 5) : '14:00',
      end_time: sch.end_time ? sch.end_time.substring(0, 5) : '15:00',
      room: sch.room || 'Ruang Utama',
      status: sch.status || 'Aktif'
    }));

    let assignedStudents = activeSchedulesData.map((sch: any) => ({
      id: sch.students?.id || sch.id,
      name: sch.students?.name || 'Siswa Bimbingan',
      grade: sch.students?.grade || 'SD',
      parent_name: sch.students?.parents?.name || 'Orang Tua / Wali',
      parent_phone: sch.students?.parents?.phone || '-',
      notes: sch.students?.notes || '',
      avatar_url: sch.students?.avatar_url || ''
    }));

    // Fallback: If no schedules assigned yet, fetch active students to display options
    if (assignedStudents.length === 0) {
      const { data: allStudents } = await supabase
        .from('students')
        .select('*, parents(name, phone, email)')
        .is('deleted_at', null)
        .eq('is_deleted', false)
        .eq('status', 'Aktif')
        .limit(10);

      assignedStudents = (allStudents || []).map((std: any) => ({
        id: std.id,
        name: std.name,
        grade: std.grade,
        parent_name: std.parents?.name || 'Orang Tua / Wali',
        parent_phone: std.parents?.phone || '-',
        notes: std.notes || '',
        avatar_url: std.avatar_url || ''
      }));
    }

    const { data: payrollData, error: payrollError } = await supabase
      .from('payrolls')
      .select('period_month, total_sessions, rate_per_session, total_amount, status, missing_rate_sessions, paid_at')
      .eq('teacher_id', id)
      .eq('period_month', month)
      .maybeSingle();

    if (payrollError) throw payrollError;

    const session = await getSessionClient();
    const groupResult = session ? await session.rpc('list_group_meetings', {
      target_month: `${month}-01`, target_teacher: id
    }) : null;
    const groupMeetings: GroupMeetingHonor[] = groupResult?.data ?? [];
    const honorEntries = [
      ...monthAttendance.filter((att) => !att.group_meeting_id).map((att) => ({ ...att, kind: 'private' })),
      ...groupMeetings.filter((meeting) => meeting.honor_amount !== null &&
        (meeting.approved_at || meeting.students.some((student) => student.attendance_id))).map((meeting) => ({
        id: meeting.id,
        student_name: `Kelompok · ${meeting.title}`,
        date: meeting.meeting_date,
        check_in: meeting.start_time.slice(0, 5),
        status: meeting.approved_at ? 'Valid' : 'PendingApproval',
        honor_amount: meeting.honor_amount,
        kind: 'group'
      }))
    ].sort((a, b) => b.date.localeCompare(a.date));

    return NextResponse.json({
      teacher: {
        id: teacher.id,
        name: teacher.name,
        email: teacher.email,
        phone: teacher.phone,
        session_rate: teacher.session_rate,
        photo_url: teacher.photo_url || teacher.users?.avatar_url || '',
        avatar_url: teacher.photo_url || teacher.users?.avatar_url || '',
        subjects: teacher.subjects || ['Umum', 'Pendampingan'],
        status: teacher.users?.status || teacher.status || 'Aktif'
      },
      attendance: monthAttendance,
      honor_entries: honorEntries,
      schedules: formattedSchedules,
      all_attendance: attendanceList,
      students: assignedStudents,
      payroll: payrollData,
      source: 'supabase'
    });
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
