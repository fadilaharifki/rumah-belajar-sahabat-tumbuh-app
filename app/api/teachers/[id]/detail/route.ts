import { toApiStatus } from '@/lib/account-api-values';
import { sql } from 'drizzle-orm';
import { apiError, apiSuccess } from '@/lib/api-response';
import { getDatabase } from '@/lib/database';
import { defaultSubjects, runGuruRequest, uuidPattern } from '../../shared';

type Teacher = { id: string; name: string; email: string; phone: string; session_rate: number;
  photo_url?: string; subjects?: string[]; status?: string; users?: { status?: string; avatar_url?: string } };
type Student = { id: string; name: string; grade: string; avatar_url?: string; notes?: string;
  parents?: { name: string; phone: string }; is_deleted?: boolean; deleted_at?: string | null; status?: string };
type Attendance = { id: string; date: string; check_in: string; check_out?: string;
  duration_minutes?: number; status?: string; approval_notes?: string; honor_amount?: number;
  group_meeting_id?: string; students?: { name: string } };
type Schedule = { id: string; teacher_id: string; student_id: string; day_of_week: number;
  start_time?: string; end_time?: string; room?: string; status?: string; students?: Student };

const studentRecord = sql`case when s.id is not null then to_jsonb(s) ||
  jsonb_build_object('parents', jsonb_build_object('name', p.name, 'phone', p.phone)) end`;

interface GroupMeetingHonor {
  id: string;
  title: string;
  meeting_date: string;
  start_time: string;
  approved_at: string | null;
  honor_amount: number | null;
  students: { attendance_id: string | null }[];
}

// GET /api/teachers/[id]/detail?month=YYYY-MM - Fetch teacher attendance, schedules, assigned students, & payroll details
export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  return runGuruRequest('GET /api/teachers/[id]/detail', async ({ client, profile, can }) => {
    const canReadAll = await can('teachers:read');
    if (!canReadAll && !(await can('teachers:read_own'))) {
      return apiError('FORBIDDEN', 'You do not have permission to view teacher details.');
    }
    const { id } = await params;
    const { searchParams } = new URL(request.url);
    const month = searchParams.get('month') || new Date().toISOString().slice(0, 7);
    if (!uuidPattern.test(id) || !/^\d{4}-(0[1-9]|1[0-2])$/.test(month) || month.startsWith('0000')) {
      return apiError('VALIDATION_ERROR', 'Invalid teacher ID or period.');
    }

    const db = getDatabase();
    const [teacherRow] = await db.execute<{ record: Teacher }>(sql`
      select to_jsonb(t) || jsonb_build_object('users', jsonb_build_object('status', u.status, 'avatar_url', u.avatar_url)) as record
      from public.teachers t left join public.users u on u.id = t.user_id where t.id = ${id} ${canReadAll ? sql.empty() : sql`and t.user_id = ${profile.id}`}
    `);
    if (!teacherRow) {
      return canReadAll
        ? apiError('NOT_FOUND', 'Teacher not found.')
        : apiError('FORBIDDEN', 'You can only view your own teacher profile.');
    }
    const teacher = teacherRow.record;

    const [attendanceRows, scheduleRows, payrollRows, groupResult] = await Promise.all([
      db.execute<{ record: Attendance }>(sql`
        select to_jsonb(a) || jsonb_build_object('students', jsonb_build_object('name', s.name)) as record
        from public.attendance_records a left join public.students s on s.id = a.student_id
        where a.teacher_id = ${id} order by a.date desc
      `),
      db.execute<{ record: Schedule }>(sql`
        select to_jsonb(sch) || jsonb_build_object('students', ${studentRecord}) as record
        from public.schedules sch
        left join public.students s on s.id = sch.student_id
        left join public.parents p on p.id = s.parent_id
        where sch.category = 'private' and sch.teacher_id = ${id}
        order by sch.start_time
      `),
      db.execute<{ record: Record<string, unknown> }>(sql`
        select jsonb_build_object(
          'period_month', period_month, 'total_sessions', total_sessions,
          'rate_per_session', rate_per_session, 'total_amount', total_amount,
          'status', status, 'missing_rate_sessions', missing_rate_sessions, 'paid_at', paid_at
        ) as record
        from public.payrolls where teacher_id = ${id} and period_month = ${month}
      `),
      client.rpc('list_group_meetings', { target_month: `${month}-01`, target_teacher: id }),
    ]);
    if (groupResult.error) throw groupResult.error;
    const attendanceData = attendanceRows.map(({ record }) => record);
    const schedulesData = scheduleRows.map(({ record }) => record);
    const payrollData = payrollRows[0]?.record ?? null;

    const attendanceList = attendanceData.map((att) => ({
      id: att.id,
      date: att.date,
      student_name: att.students?.name || 'Student',
      check_in: att.check_in,
      check_out: att.check_out || '-',
      duration_minutes: att.duration_minutes || 60,
      status: att.status || 'CheckIn',
      approval_notes: att.approval_notes || null,
      honor_amount: att.honor_amount ?? null,
      group_meeting_id: att.group_meeting_id ?? null
    }));

    // Filter attendance by requested month
    const monthAttendance = attendanceList.filter((att) =>
      att.date.startsWith(month)
    );

    const activeSchedulesData = schedulesData.filter((sch) => {
      if (sch.students) {
        if (sch.students.is_deleted || sch.students.deleted_at) return false;
        if (sch.students.status === 'inactive') return false;
      }
      return true;
    });

    const formattedSchedules = activeSchedulesData.map((sch) => ({
      id: sch.id,
      teacher_id: sch.teacher_id,
      teacher_name: teacher.name,
      teacher_photo: teacher.photo_url || teacher.users?.avatar_url || '',
      student_id: sch.student_id,
      student_name: sch.students?.name || 'Student',
      student_grade: sch.students?.grade || 'Elementary',
      student_avatar: sch.students?.avatar_url || '',
      day_of_week: sch.day_of_week,
      start_time: sch.start_time ? sch.start_time.substring(0, 5) : '14:00',
      end_time: sch.end_time ? sch.end_time.substring(0, 5) : '15:00',
      room: sch.room || 'Main room',
      status: toApiStatus(sch.status)
    }));

    const studentsById = new Map<string, Student>();
    for (const { students: student } of activeSchedulesData) {
      if (student) studentsById.set(student.id, student);
    }

    let assignedStudents = Array.from(studentsById.values(), (student) => ({
      id: student.id,
      name: student.name || 'Student',
      grade: student.grade || 'Elementary',
      parent_name: student.parents?.name || 'Parent or guardian',
      parent_phone: student.parents?.phone || '-',
      notes: student.notes || '',
      avatar_url: student.avatar_url || '',
    }));

    // Fallback: If no schedules assigned yet, fetch active students to display options
    if (canReadAll && assignedStudents.length === 0) {
      const allStudents = await db.execute<{ record: Student }>(sql`
        select ${studentRecord} as record
        from public.students s left join public.parents p on p.id = s.parent_id
        where s.deleted_at is null and not s.is_deleted and s.status = 'active'
        order by s.name, s.id limit 10
      `);

      assignedStudents = allStudents.map(({ record: std }) => ({
        id: std.id,
        name: std.name,
        grade: std.grade,
        parent_name: std.parents?.name || 'Parent or guardian',
        parent_phone: std.parents?.phone || '-',
        notes: std.notes || '',
        avatar_url: std.avatar_url || ''
      }));
    }

    const groupMeetings: GroupMeetingHonor[] = groupResult.data ?? [];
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

    return apiSuccess({
      teacher: {
        id: teacher.id,
        name: teacher.name,
        email: teacher.email,
        phone: teacher.phone,
        session_rate: teacher.session_rate,
        photo_url: teacher.photo_url || teacher.users?.avatar_url || '',
        avatar_url: teacher.photo_url || teacher.users?.avatar_url || '',
        subjects: teacher.subjects || defaultSubjects,
        status: toApiStatus(teacher.users?.status || teacher.status)
      },
      attendance: monthAttendance,
      honor_entries: honorEntries,
      schedules: formattedSchedules,
      all_attendance: attendanceList,
      students: assignedStudents,
      payroll: payrollData && { ...payrollData, status: payrollData.status === 'Lunas' ? 'paid' : payrollData.status },
    });
  });
}
