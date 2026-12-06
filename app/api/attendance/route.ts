import { attendanceFilters } from '@/lib/attendance-filters';
import { sql } from 'drizzle-orm';
import { apiError, apiPaginated, apiSuccess, readPagination } from '@/lib/api-response';
import { createGroupMeeting, isId, isMonth, listGroupMeetings, updateGroupMeeting } from './group';
import { attendanceScope, can, isDate, isTime, readBody, runAttendance } from './shared';

export const maxDuration = 60;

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
  const status = query.get('status');
  if ((teacherId !== null && !isId(teacherId)) || (month !== null && !isMonth(month)) ||
      (meetingId !== null && (!isId(meetingId) || !month))) {
    return apiError('VALIDATION_ERROR', 'Invalid teacher, meeting, or month.');
  }

  if (status !== null && !attendanceFilters.some((filter) => filter === status)) {
    return apiError('VALIDATION_ERROR', 'Invalid attendance status filter.');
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
    const summarizeGroups = status === 'all' && hasPagination && month && !meetingId && actor.category !== 'Wali';
    let groupMeetings: Record<string, unknown>[] = [];
    if (summarizeGroups) {
      const { data, error } = await client.rpc('list_group_meetings', { target_month: `${month}-01` });
      if (error) throw error;
      groupMeetings = (data ?? []).flatMap((meeting: Record<string, unknown> & {
        teacher_id: string;
        students: { attendance_id: string | null }[];
      }) => {
        if ((teacherId && meeting.teacher_id !== teacherId) || !meeting.students.some((student) => student.attendance_id)) return [];
        const summary: Record<string, unknown> = { ...meeting };
        delete summary.honor_amount;
        return [summary];
      });
    }
    const groupIds = groupMeetings.map((meeting) => sql`${meeting.id}`);
    const separateAttendance = groupIds.length
      ? sql`(a.group_meeting_id is null or a.group_meeting_id not in (${sql.join(groupIds, sql`, `)}))`
      : sql`true`;
    const effectiveStatus = sql`coalesce(a.status::text, j.approval_status::text, 'CheckIn')`;
    const filters = {
      all: sql`true`,
      pending_approval: sql`${effectiveStatus} = 'PendingApproval'`,
      revision: sql`${effectiveStatus} = 'NeedRevision'`,
      valid: sql`${effectiveStatus} in ('Valid', 'ManualVerified')`,
      invalid: sql`${effectiveStatus} = 'Invalid'`,
      need_report: sql`(${effectiveStatus} = 'CheckIn' or j.id is null)`,
    };
    const selectedFilter = attendanceFilters.find((filter) => filter === status) ?? 'all';
    const baseWhere = sql`where ${scope}
      ${teacherId ? sql`and a.teacher_id = ${teacherId}` : sql.empty()}
      ${month ? sql`and a.date >= (${month + '-01'})::date and a.date < (${month + '-01'})::date + interval '1 month'` : sql.empty()}
    `;
    const where = sql`${baseWhere} and ${filters[selectedFilter]} and ${separateAttendance}`;
    const from = sql`
      from public.attendance_records a ${attendanceJoins}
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
    `;
    const page = hasPagination ? pagination : null;
    const attendance = sql`
      select ${attendanceFields},
        ${effectiveStatus} as status,
        ${status !== null ? sql`(
          select 1 + count(*)::int from public.learning_sessions previous
          where previous.kind = 'journal' and previous.teacher_id = a.teacher_id
            and previous.student_id = a.student_id
            and date_trunc('month', previous.session_date::timestamp) = date_trunc('month', a.date::timestamp)
        ) as next_session_number,` : sql.empty()}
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
      ${where}
    `;
    const window = page ? sql`limit ${page.pageSize} offset ${page.offset}` : sql.empty();
    const mixedRows = groupMeetings.length ? await tx.execute<{
      kind: 'attendance' | 'group';
      item: Record<string, unknown>;
    }>(sql`
      select kind, item from (
        select 'attendance' as kind, to_jsonb(record) as item, record.date, record.check_in::time as start_time, record.id
        from (${attendance}) record
        union all
        select 'group', meeting.item, (meeting.item->>'meeting_date')::date,
          (meeting.item->>'start_time')::time, (meeting.item->>'id')::uuid
        from jsonb_array_elements(${JSON.stringify(groupMeetings)}::text::jsonb) meeting(item)
      ) combined
      order by date desc, start_time asc, id desc
      ${window}
    `) : [];
    const rows = groupMeetings.length
      ? mixedRows.filter(({ kind }) => kind === 'attendance').map(({ item }) => item)
      : Array.from(await tx.execute(sql`
          select * from (${attendance}) record order by date desc, check_in asc, id desc ${window}
        `));
    const pageGroups = mixedRows.filter(({ kind }) => kind === 'group').map(({ item }) => item);
    if (!page) return apiSuccess(Array.from(rows));
    if (status === null) {
      const [count] = await tx.execute<{ total: number }>(sql`select count(*)::int as total ${from} ${where}`);
      return apiPaginated(Array.from(rows), { ...page, total: count.total });
    }

    const aggregates = attendanceFilters.filter((filter) => filter !== 'all').map((filter) =>
      sql`count(*) filter (where ${filters[filter]})::int as ${sql.identifier(filter)}`);
    const [counts] = await tx.execute<Record<string, number>>(sql`
      select count(*) filter (where ${separateAttendance})::int + ${groupMeetings.length}::int as "all",
        ${sql.join(aggregates, sql`, `)}
      ${from} ${baseWhere}
    `);
    const revisions = pageGroups.length ? await tx.execute<{ group_meeting_id: string; total: number }>(sql`
      select a.group_meeting_id, count(*)::int as total ${from} ${baseWhere}
      and a.group_meeting_id in (${sql.join(pageGroups.map((meeting) => sql`${meeting.id}`), sql`, `)}) and (
        ${filters.revision} or (${filters.invalid} and coalesce(nullif(a.approval_notes, ''), j.rejection_reason, '') <> '')
      )
      group by a.group_meeting_id
    `) : [];
    return apiPaginated(Array.from(rows), { ...page, total: counts[selectedFilter] }, {
      counts,
      groupMeetings: pageGroups,
      groupRevisionCounts: Object.fromEntries(revisions.map(({ group_meeting_id, total }) => [group_meeting_id, total])),
    });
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
