import { sql } from 'drizzle-orm';
import { apiError, apiPaginated, apiSuccess, readPagination } from '@/lib/api-response';
import { createGroupMeeting, isId, isMonth, listGroupMeetings, updateGroupMeeting } from './group';
import { attendanceScope, can, isDate, isTime, readBody, runAttendance } from './shared';

const attendanceJoins = sql`
  left join public.teachers t on t.id = a.teacher_id
  left join public.students st on st.id = a.student_id
`;
const attendanceFields = sql`
  a.id, a.schedule_id, a.group_meeting_id, a.teacher_id, a.student_id, a.date,
  coalesce(nullif(t.name, ''), 'Guru Pengajar') as teacher_name,
  coalesce(t.photo_url, '') as teacher_photo,
  coalesce(nullif(st.name, ''), 'Siswa Bimbingan') as student_name,
  coalesce(nullif(st.grade, ''), 'SD') as student_grade,
  coalesce(st.avatar_url, '') as student_avatar,
  coalesce(left(a.check_in::text, 5), '14:00') as check_in,
  coalesce(left(a.check_out::text, 5), '-') as check_out,
  coalesce(nullif(a.duration_minutes, 0), 90) as duration_minutes,
  a.approved_by, a.created_at, a.updated_at
`;

export async function GET(request: Request) {
  const query = new URL(request.url).searchParams;
  const category = query.get('category') ?? 'private';
  if (category === 'group') return listGroupMeetings(query.get('month'));
  if (category !== 'private') return apiError('VALIDATION_ERROR', 'Invalid attendance category.');

  const teacherId = query.get('teacher_id');
  const meetingId = query.get('group_meeting_id');
  const month = query.get('month');
  if ((teacherId !== null && !isId(teacherId)) || (meetingId !== null && (!isId(meetingId) || !isMonth(month)))) {
    return apiError('VALIDATION_ERROR', 'Invalid teacher, meeting, or month.');
  }

  const hasPagination = query.has('page') || query.has('pageSize') || query.has('limit');
  const legacyLimit = query.get('limit');
  if (!query.has('pageSize') && legacyLimit !== null) query.set('pageSize', legacyLimit);
  const pagination = readPagination(query);
  if (hasPagination && !pagination) return apiError('VALIDATION_ERROR', 'Invalid page or page size.');

  return runAttendance(['read'], async (tx, actor, client) => {
    let scope = attendanceScope(actor);
    if (meetingId) {
      const { data, error } = await client.rpc('list_group_meetings', { target_month: `${month}-01` });
      if (error) throw error;
      const meeting = (data ?? []).find((entry: { id: string }) => entry.id === meetingId);
      if (!meeting) return apiError('NOT_FOUND', 'The meeting was not found or could not be accessed.');
      const ids: string[] = meeting.students.flatMap((student: { attendance_id: string | null }) =>
        student.attendance_id ? [student.attendance_id] : []);
      scope = ids.length
        ? sql`a.group_meeting_id = ${meetingId} and a.id in (${sql.join(ids.map((id) => sql`${id}`), sql`, `)})`
        : sql`false`;
    }
    const where = sql`where ${scope} ${teacherId ? sql`and a.teacher_id = ${teacherId}` : sql.empty()}`;
    const from = sql`from public.attendance_records a ${attendanceJoins}`;
    const page = hasPagination ? pagination : null;
    const rows = await tx.execute(sql`
      select ${attendanceFields},
        coalesce(a.status::text, j.approval_status::text, 'CheckIn') as status,
        coalesce(nullif(a.approval_notes, ''), j.rejection_reason) as approval_notes,
        coalesce(a.approved_at, j.approved_at) as approved_at,
        case when j.id is not null then jsonb_build_object(
          'id', j.id, 'session_number', coalesce(nullif(j.session_number, 0), 1),
          'activities', j.activities, 'results_recommendations', j.results_recommendations,
          'approval_status', coalesce(j.approval_status::text, 'PendingApproval'),
          'approver_id', j.approver_id, 'rejection_reason', j.rejection_reason,
          'created_at', j.created_at, 'updated_at', j.updated_at
        ) end as session_log
      ${from}
      left join lateral (
        select l.* from public.learning_sessions l where l.kind = 'journal' and (
          l.attendance_id = a.id or (
            a.group_meeting_id is null and l.attendance_id is null and l.teacher_id = a.teacher_id
            and l.student_id = a.student_id and l.session_date = a.date
          )
        )
        order by (l.attendance_id is not null) desc, l.updated_at desc nulls last, l.id
        limit 1
      ) j on true
      ${where}
      order by a.date desc, a.id desc
      ${page ? sql`limit ${page.pageSize} offset ${page.offset}` : sql.empty()}
    `);
    if (!page) return apiSuccess(Array.from(rows));
    const [count] = await tx.execute<{ total: number }>(sql`select count(*)::int as total ${from} ${where}`);
    return apiPaginated(Array.from(rows), { ...page, total: count.total });
  }, { snapshot: true });
}

export async function POST(request: Request) {
  const body = await readBody(request);
  if (!body) return apiError('VALIDATION_ERROR', 'Invalid attendance body.');
  if (body.category === 'group') {
    return Object.hasOwn(body, 'month') ? listGroupMeetings(body.month, true) : createGroupMeeting(body);
  }
  if (body.category !== undefined && body.category !== 'private') {
    return apiError('VALIDATION_ERROR', 'Invalid attendance category.');
  }

  const { teacher_id: teacherId, student_id: studentId, schedule_id: scheduleId, bypass_schedule: bypass } = body;
  const now = new Date();
  const date = body.date ?? now.toLocaleDateString('en-CA', { timeZone: 'Asia/Jakarta' });
  const time = body.check_in ?? now.toLocaleTimeString('en-GB', {
    timeZone: 'Asia/Jakarta', hour: '2-digit', minute: '2-digit',
  });
  if (!isId(teacherId) || !isId(studentId) || (scheduleId != null && !isId(scheduleId)) ||
      (bypass !== undefined && typeof bypass !== 'boolean') || !isDate(date) || !isTime(time)) {
    return apiError('VALIDATION_ERROR', 'Check the teacher, student, schedule, date, and check-in time.');
  }

  return runAttendance(['create'], async (tx, actor) => {
    if (bypass && !can(actor, 'bypass_schedule')) {
      return apiError('FORBIDDEN', 'You do not have permission to check in without a schedule.');
    }
    if (!actor.owner && actor.category === 'Guru') {
      const [teacher] = await tx.execute(sql`
        select id from public.teachers where id = ${teacherId} and user_id in (${actor.id}, ${actor.auth_user_id})
      `);
      if (!teacher) return apiError('FORBIDDEN', 'You can only check in for your own classes.');
    }

    const weekday = new Date(`${date}T12:00:00Z`).toLocaleDateString('id-ID', { weekday: 'long', timeZone: 'UTC' });
    const [schedule] = await tx.execute<{ id: string }>(sql`
      select id from public.schedules where category = 'private'
        and teacher_id = ${teacherId} and student_id = ${studentId} and status is distinct from 'Nonaktif'
        and day_of_week = ${weekday}
        ${scheduleId ? sql`and id = ${scheduleId}` : sql.empty()}
      order by start_time, id limit 1
    `);
    if (!schedule && (scheduleId || !bypass)) {
      return apiError('VALIDATION_ERROR', 'No active schedule matches this teacher, student, and date.');
    }
    const resolvedScheduleId = schedule?.id ?? null;

    // Serialize retries for the same teacher, student, and day before checking for duplicates.
    const lockKey = [teacherId.toLowerCase(), studentId.toLowerCase(), date].join(':');
    await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${lockKey}, 0))`);
    const [existing] = await tx.execute(sql`
      select ${attendanceFields}, a.status
      from public.attendance_records a ${attendanceJoins}
      where a.teacher_id = ${teacherId} and a.student_id = ${studentId}
        and a.date = ${date} and a.group_meeting_id is null
        ${resolvedScheduleId ? sql`and a.schedule_id = ${resolvedScheduleId}` : sql.empty()}
      order by a.id limit 1
    `);
    if (existing) return apiSuccess(existing, { meta: { alreadyCheckedIn: true } });

    const [created] = await tx.execute(sql`
      with checked_in as (
        insert into public.attendance_records (teacher_id, student_id, schedule_id, date, check_in, status)
        values (${teacherId}, ${studentId}, ${resolvedScheduleId}, ${date}, ${time}, 'CheckIn')
        returning *
      )
      select ${attendanceFields}, a.status from checked_in a ${attendanceJoins}
    `);
    return apiSuccess(created, { status: 201 });
  });
}

export async function PATCH(request: Request) {
  const body = await readBody(request);
  if (body?.category !== 'group') return apiError('VALIDATION_ERROR', 'Invalid attendance category.');
  return updateGroupMeeting(body);
}
