import { sql } from 'drizzle-orm';
import { apiError, apiPaginated, apiSuccess, readPagination } from '@/lib/api-response';
import { isId } from '../attendance/group';
import { attendanceScope, can, isDate, readBody, runAttendance } from '../attendance/shared';

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const paginated = params.has('page') || params.has('pageSize');
  const pagination = paginated ? readPagination(params) : null;
  if (paginated && !pagination) return apiError('VALIDATION_ERROR', 'Invalid page or page size.');

  return runAttendance(['read'], async (tx, actor) => {
    const from = sql`
      from public.learning_sessions l
      left join public.teachers t on t.id = l.teacher_id
      left join public.students st on st.id = l.student_id
    `;
    const where = sql`where l.kind = 'journal' and ${attendanceScope(actor)}`;
    const rows = await tx.execute(sql`
      select l.*,
        case when t.id is not null then jsonb_build_object('id', t.id, 'name', t.name, 'supervisor_id', t.supervisor_id) end as teachers,
        case when st.id is not null then jsonb_build_object('id', st.id, 'name', st.name, 'grade', st.grade) end as students,
        to_jsonb(a) as attendance_records
      ${from}
      left join public.attendance_records a on a.id = l.attendance_id
      ${where}
      order by l.session_date desc, l.id desc
      ${pagination ? sql`limit ${pagination.pageSize} offset ${pagination.offset}` : sql.empty()}
    `);
    if (!pagination) return apiSuccess(Array.from(rows));
    const [count] = await tx.execute<{ total: number }>(sql`select count(*)::int as total ${from} ${where}`);
    return apiPaginated(Array.from(rows), { ...pagination, total: count.total });
  }, { snapshot: true });
}

type Attendance = {
  id: string;
  status: string;
  approval_notes: string | null;
  group_meeting_id: string | null;
  schedule_id: string | null;
};

export async function POST(request: Request) {
  const body = await readBody(request);
  if (!body) return apiError('VALIDATION_ERROR', 'Invalid journal body.');

  const {
    attendance_id: attendanceId, teacher_id: teacherId, student_id: studentId,
    session_number: sessionNumber = 1, activities, results_recommendations: recommendations,
  } = body;
  const now = new Date();
  const today = now.toLocaleDateString('en-CA', { timeZone: 'Asia/Jakarta' });
  const sessionDate = body.session_date ?? today;
  if (!isId(teacherId) || !isId(studentId) || (attendanceId != null && !isId(attendanceId)) ||
      !isDate(sessionDate) || typeof sessionNumber !== 'number' || !Number.isInteger(sessionNumber) ||
      sessionNumber < 1 || sessionNumber > 2147483647 || typeof activities !== 'string' || !activities.trim() ||
      typeof recommendations !== 'string' || !recommendations.trim()) {
    return apiError('VALIDATION_ERROR', 'Provide a valid teacher, student, session date, session number, activities, and recommendations.');
  }
  if (sessionDate > today) return apiError('VALIDATION_ERROR', 'A journal cannot be submitted for a future session.');

  return runAttendance(['create', 'update'], async (tx, actor) => {
    const [teacher] = await tx.execute<{ supervisor_id: string | null }>(sql`
      select t.supervisor_id from public.teachers t
      join public.students st on st.id = ${studentId}
      where t.id = ${teacherId} and ${attendanceScope(actor)}
    `);
    if (!teacher || (!actor.owner && actor.category === 'Wali')) {
      return apiError('FORBIDDEN', 'You do not have access to submit a journal for this teacher and student.');
    }

    // Share the check-in lock so concurrent submissions can reliably find and reuse the attendance.
    const key = [teacherId.toLowerCase(), studentId.toLowerCase(), sessionDate].join(':');
    await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${key}, 0))`);
    const matchesAttendance = sql`
      where teacher_id = ${teacherId} and student_id = ${studentId} and date = ${sessionDate}
      ${attendanceId ? sql`and id = ${attendanceId}` : sql.empty()}
    `;
    const matches = await tx.execute<Attendance>(sql`
      select id, status, approval_notes, group_meeting_id, schedule_id
      from public.attendance_records ${matchesAttendance} limit 2
    `);
    if (matches.length > 1) {
      return apiError('CONFLICT', 'Multiple sessions match this date. Select an attendance record for the journal.');
    }
    let [attendance] = matches;
    const meetingId = attendance?.group_meeting_id;
    if (meetingId) {
      // Group review and deletion lock the meeting before its attendance and journals.
      await tx.execute(sql`select id from public.learning_sessions where id = ${meetingId} and kind = 'group_meeting' for update`);
    }
    if (attendance) {
      [attendance] = await tx.execute<Attendance>(sql`
        select id, status, approval_notes, group_meeting_id, schedule_id
        from public.attendance_records ${matchesAttendance} and id = ${attendance.id} for update
      `);
      if (!attendance) return apiError('CONFLICT', 'The attendance record changed. Reload the session and try again.');
    } else if (attendanceId) {
      return apiError('VALIDATION_ERROR', 'Attendance does not match the teacher, student, and session date.');
    }

    const revision = attendance?.status === 'NeedRevision' ||
      (attendance?.status === 'Invalid' && Boolean(attendance.approval_notes));
    if (!can(actor, 'bypass_schedule') && !revision) {
      if (sessionDate < today) {
        return apiError('VALIDATION_ERROR', 'The submission window closed at the end of the session date in Jakarta.');
      }
      if (!meetingId) {
        const weekday = new Date(`${sessionDate}T12:00:00Z`).toLocaleDateString('id-ID', { weekday: 'long', timeZone: 'UTC' });
        const time = now.toLocaleTimeString('en-GB', { timeZone: 'Asia/Jakarta', hour: '2-digit', minute: '2-digit' });
        const schedules = await tx.execute<{ day_of_week: string; start_time: string }>(sql`
          select day_of_week, left(start_time::text, 5) as start_time
          from public.schedules
          where category = 'private' and teacher_id = ${teacherId} and student_id = ${studentId}
            and status = 'Aktif'
            ${attendance?.schedule_id ? sql`and id = ${attendance.schedule_id}` : sql.empty()}
          order by start_time, id
        `);
        const schedule = schedules.find((entry) => entry.day_of_week === weekday);
        if (!schedule && schedules.length > 0) return apiError('VALIDATION_ERROR', 'There is no scheduled session on this date.');
        if (schedule && time < schedule.start_time) {
          return apiError('VALIDATION_ERROR', `The scheduled session starts at ${schedule.start_time} Jakarta time.`);
        }
      }
    }

    const linkedJournal = attendance ? sql`attendance_id = ${attendance.id}` : sql`false`;
    const standaloneJournal = meetingId ? sql`false` : sql`
      attendance_id is null and teacher_id = ${teacherId} and student_id = ${studentId} and session_date = ${sessionDate}
    `;
    const [existing] = await tx.execute<{ id: string; approval_status: string }>(sql`
      select id, approval_status from public.learning_sessions
      where kind = 'journal' and (${linkedJournal} or (${standaloneJournal}))
      order by (attendance_id is not null) desc, updated_at desc nulls last, id
      limit 1 for update
    `);

    if (existing?.approval_status === 'Valid' || attendance?.status === 'Valid' || attendance?.status === 'ManualVerified') {
      return apiError('CONFLICT', 'An approved session cannot be resubmitted.');
    }
    if (!existing && !can(actor, 'create')) return apiError('FORBIDDEN', 'You do not have permission to create a journal.');

    const [journal] = await tx.execute(existing ? sql`
      update public.learning_sessions set attendance_id = ${attendance?.id ?? null}, session_number = ${sessionNumber},
        activities = ${activities}, results_recommendations = ${recommendations}, approval_status = 'PendingApproval',
        approver_id = ${teacher.supervisor_id}, verified = false, approved_at = null
      where kind = 'journal' and id = ${existing.id}
      returning *
    ` : sql`
      insert into public.learning_sessions (
        kind, attendance_id, teacher_id, student_id, session_date, session_number,
        activities, results_recommendations, approval_status, approver_id, verified
      ) values (
        'journal', ${attendance?.id ?? null}, ${teacherId}, ${studentId}, ${sessionDate}, ${sessionNumber},
        ${activities}, ${recommendations}, 'PendingApproval', ${teacher.supervisor_id}, false
      )
      returning *
    `);

    if (attendance) {
      await tx.execute(sql`
        update public.attendance_records set status = 'PendingApproval', approved_by = ${teacher.supervisor_id},
          approved_at = null
        where id = ${attendance.id}
      `);
    }
    return apiSuccess(journal, { status: existing ? 200 : 201 });
  });
}
