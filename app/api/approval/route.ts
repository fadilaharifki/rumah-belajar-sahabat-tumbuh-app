import { sql, type SQL } from 'drizzle-orm';
import { apiError, apiSuccess, handleApiError } from '@/lib/api-response';
import { getDatabase } from '@/lib/database';
import { checkServerPermission, getSessionClient } from '@/lib/serverAuth';
import { hasEvaluation } from '@/utils/evaluation';

const isSupabaseConfigured = Boolean(
  process.env.NEXT_PUBLIC_SUPABASE_URL &&
  !process.env.NEXT_PUBLIC_SUPABASE_URL.includes('placeholder')
);

interface GroupMeetingForReview {
  id: string;
  teacher_id: string;
  teacher_name: string;
  title: string;
  meeting_date: string;
  start_time: string;
  honor_amount: number | null;
  approved_at: string | null;
  paid: boolean;
  can_approve: boolean;
  students: { id: string; name: string; attendance_id: string | null }[];
}

type Teacher = {
  id: string;
  user_id: string | null;
  name: string;
  email: string;
  photo_url: string | null;
  phone: string | null;
  session_rate: number | null;
  supervisor_id: string | null;
};

type Student = { id: string; name: string; grade: string | null; avatar_url: string | null };
type Attendance = {
  id: string;
  teacher_id: string;
  student_id: string;
  date: string;
  check_in: string;
  check_out: string | null;
  duration_minutes: number | null;
  group_meeting_id: string | null;
  honor_amount: number | null;
  status: string | null;
  approved_by: string | null;
  approved_at: string | null;
  approval_notes: string | null;
  created_at: string;
  updated_at: string;
  students: Student | null;
};

type Journal = {
  id: string;
  attendance_id: string | null;
  teacher_id: string;
  student_id: string;
  session_date: string;
  session_number: number | null;
  start_time: string | null;
  end_time: string | null;
  session_fee: number | null;
  activities?: string;
  results_recommendations?: string;
  materi_ajar?: string;
  notes?: string;
  catatan_progress?: string;
  photo_url: string | null;
  approval_status: string | null;
  rejection_reason: string | null;
  approver_id: string | null;
  approved_at: string | null;
  created_at: string;
  updated_at: string;
  students?: Student | null;
};

const uuidPattern = /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i;
const emptyCounts = { pending: 0, revision: 0, valid: 0, invalid: 0, total: 0 };
const studentJson = sql`case when student.id is not null then jsonb_build_object(
  'id', student.id, 'name', student.name, 'grade', student.grade, 'avatar_url', student.avatar_url
) end`;

function matchIds(column: SQL, ids: string[]) {
  return sql`${column} = any(${'{' + ids.join(',') + '}'}::uuid[])`;
}

function inMonth(column: SQL, startDate: string | null) {
  return startDate ? sql`and ${column} >= ${startDate}::date
    and ${column} < ${startDate}::date + interval '1 month'` : sql.empty();
}

async function readAttendance(filter: SQL) {
  const rows = await getDatabase().execute<{ record: Attendance }>(sql`
    select to_jsonb(a) || jsonb_build_object('students', ${studentJson}) as record
    from public.attendance_records a
    left join public.students student on student.id = a.student_id
    where ${filter}
    order by a.date desc, a.created_at desc
  `);
  return rows.map(({ record }) => record);
}

// GET /api/approval - Fetch session reports for approval scoped by supervisor hierarchy
export async function GET(request: Request) {
  if (!isSupabaseConfigured) {
    return apiSuccess([], { meta: { counts: emptyCounts, source: 'mock' } });
  }

  try {
    const { searchParams } = new URL(request.url);
    const statusParam = searchParams.get('status') || 'all'; // 'PendingApproval' | 'Valid' | 'Invalid' | 'all'
    const month = searchParams.get('month'); // e.g. '2026-11'
    const teacherIdFilter = searchParams.get('teacher_id');
    const supervisorIdFilter = searchParams.get('supervisor_id');
    if (month && month !== 'all' && (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month) || month.startsWith('0000'))) {
      return apiError('VALIDATION_ERROR', 'Select a valid period.');
    }
    if ([teacherIdFilter, supervisorIdFilter].some((id) => id && id !== 'all' && !uuidPattern.test(id))) {
      return apiError('VALIDATION_ERROR', 'Invalid teacher or supervisor ID.');
    }

    const client = await getSessionClient();
    const { data: auth } = await client?.auth.getUser() ?? {};
    if (!client || !auth?.user) {
      return apiError('UNAUTHENTICATED', 'Sign in again to access evaluation approvals.');
    }

    const { data: userRecord, error: profileError } = await client.from('users')
      .select('id, auth_user_id, email, category, role_id, status')
      .eq('auth_user_id', auth.user.id)
      .maybeSingle();
    if (profileError) throw profileError;
    if (!userRecord || userRecord.status !== 'Aktif') {
      return apiError('FORBIDDEN', 'An active account is required to access evaluation approvals.');
    }

    const isOwner = userRecord.category === 'Pemilik' ||
      userRecord.role_id === '11111111-1111-1111-1111-000000000001';
    if (!isOwner && !(userRecord.role_id && await checkServerPermission(userRecord.role_id, 'attendance:approve', client))) {
      return apiError('FORBIDDEN', 'You do not have permission to access evaluation approvals.');
    }

    if (!process.env.DATABASE_URL) {
      return apiError('DATABASE_UNAVAILABLE', 'The database connection is not configured.');
    }

    const db = getDatabase();
    const teacherRows = await db.execute<{ record: Teacher }>(sql`
      select jsonb_build_object(
        'id', id, 'user_id', user_id, 'name', name, 'email', email,
        'photo_url', photo_url, 'phone', phone, 'session_rate', session_rate,
        'supervisor_id', supervisor_id
      ) as record
      from public.teachers
    `);
    const teachersList = teacherRows.map(({ record }) => record);

    // Collect all unique IDs that can identify the current user across tables
    const userIdentifierSet = new Set<string>();
    if (userRecord?.id) userIdentifierSet.add(userRecord.id);
    if (userRecord?.auth_user_id) userIdentifierSet.add(userRecord.auth_user_id);

    // Find current user's own teacher record (if any)
    const ownTeacher = teachersList.find(
      (t) =>
        (t.user_id && userIdentifierSet.has(t.user_id)) ||
        userIdentifierSet.has(t.id) ||
        (userRecord?.email && t.email && t.email.toLowerCase() === userRecord.email.toLowerCase())
    );
    const ownTeacherId = ownTeacher?.id;
    if (ownTeacherId) userIdentifierSet.add(ownTeacherId);
    if (ownTeacher?.user_id) userIdentifierSet.add(ownTeacher.user_id);

    // 3. Determine which teachers' reports this user is permitted to review
    let allowedTeacherIds: string[] = [];

    if (isOwner) {
      // Pemilik can view all teachers (optionally filtered by supervisor or teacher)
      let filtered = teachersList;
      if (supervisorIdFilter && supervisorIdFilter !== 'all') {
        filtered = filtered.filter((t) => t.supervisor_id === supervisorIdFilter);
      }
      if (teacherIdFilter && teacherIdFilter !== 'all') {
        filtered = filtered.filter((t) => t.id === teacherIdFilter);
      }
      allowedTeacherIds = filtered.map((t) => t.id);
    } else {
      // Guru Senior / Koordinator: teachers who have this user as supervisor_id
      // Exclude their own teacher_id (Anti-Self Approval)
      const supervisees = teachersList.filter((t) => {
        const isSupervised = Boolean(t.supervisor_id && userIdentifierSet.has(t.supervisor_id));
        const isNotSelf = !userIdentifierSet.has(t.id) && !(t.user_id && userIdentifierSet.has(t.user_id));
        return isSupervised && isNotSelf;
      });

      if (teacherIdFilter && teacherIdFilter !== 'all') {
        allowedTeacherIds = supervisees.filter((t) => t.id === teacherIdFilter).map((t) => t.id);
      } else {
        allowedTeacherIds = supervisees.map((t) => t.id);
      }
    }

    const startDate = month && month !== 'all' ? `${month}-01` : null;
    const [attendanceRecords, groupResult] = await Promise.all([
      allowedTeacherIds.length
        ? readAttendance(sql`${matchIds(sql`a.teacher_id`, allowedTeacherIds)} ${inMonth(sql`a.date`, startDate)}`)
        : Promise.resolve<Attendance[]>([]),
      // The RPC evaluates auth.uid() using the caller's Supabase session.
      client.rpc('list_group_meetings', {
        target_month: startDate,
        target_teacher: teacherIdFilter && teacherIdFilter !== 'all' ? teacherIdFilter : null
      })
    ]);
    if (groupResult.error) throw groupResult.error;

    const meetings = (groupResult.data ?? []) as GroupMeetingForReview[];
    const allowedTeachers = new Set(allowedTeacherIds);
    const knownAttendanceIds = new Set(attendanceRecords.map((attendance) => attendance.id));
    const missingGroupAttendanceIds = meetings.filter((meeting) => meeting.can_approve)
      .flatMap((meeting) => meeting.students.flatMap(({ attendance_id }) =>
        attendance_id && !knownAttendanceIds.has(attendance_id) ? [attendance_id] : []));
    if (missingGroupAttendanceIds.length) {
      attendanceRecords.push(...await readAttendance(matchIds(sql`a.id`, missingGroupAttendanceIds)));
    }
    const journalAttendanceIds = [...new Set([
      ...attendanceRecords.map((attendance) => attendance.id),
      ...meetings.filter((meeting) => meeting.can_approve || allowedTeachers.has(meeting.teacher_id))
        .flatMap((meeting) => meeting.students.flatMap((student) => student.attendance_id ? [student.attendance_id] : []))
    ])];

    const [sessionLogs, standaloneData] = await Promise.all([
      journalAttendanceIds.length ? db.execute<{ record: Journal }>(sql`
        select to_jsonb(j) as record from public.learning_sessions j
        where j.kind = 'journal' and ${matchIds(sql`j.attendance_id`, journalAttendanceIds)}
      `) : [],
      allowedTeacherIds.length ? db.execute<{ record: Journal }>(sql`
        select to_jsonb(j) || jsonb_build_object('students', ${studentJson}) as record
        from public.learning_sessions j
        left join public.students student on student.id = j.student_id
        where j.kind = 'journal' and j.attendance_id is null
          and ${matchIds(sql`j.teacher_id`, allowedTeacherIds)} ${inMonth(sql`j.session_date`, startDate)}
      `) : [],
    ]);
    const logMap = new Map<string, Journal>();
    for (const { record } of sessionLogs) {
      if (record.attendance_id && hasEvaluation(record)) logMap.set(record.attendance_id, record);
    }
    const readyMeetingIds = new Set(meetings.filter((meeting) => {
      const present = meeting.students.filter((student) => student.attendance_id !== null);
      return present.length > 0 && present.every((student) => {
        if (!student.attendance_id) return false;
        const journal = logMap.get(student.attendance_id);
        return journal?.teacher_id === meeting.teacher_id && journal?.student_id === student.id &&
          journal?.session_date === meeting.meeting_date;
      });
    }).map((meeting) => meeting.id));

    const userIdsToFetch = [...new Set([
      ...attendanceRecords.map((attendance) => attendance.approved_by),
      ...standaloneData.map(({ record }) => record.approver_id),
      ...teachersList.map((teacher) => teacher.supervisor_id),
    ].filter((id): id is string => Boolean(id)))];

    const usersMap = new Map<string, string>();
    if (userIdsToFetch.length > 0) {
      const usersData = await db.execute<{ id: string; auth_user_id: string | null; full_name: string }>(sql`
        select id, auth_user_id, full_name from public.users
        where ${matchIds(sql`id`, userIdsToFetch)} or ${matchIds(sql`auth_user_id`, userIdsToFetch)}
      `);
      for (const user of usersData) {
        usersMap.set(user.id, user.full_name);
        if (user.auth_user_id) usersMap.set(user.auth_user_id, user.full_name);
      }
    }

    const teacherMap = new Map(teachersList.map((t) => [t.id, t]));

    // 7. Format and merge approval data
    const allItems = attendanceRecords
      .filter((att) => logMap.has(att.id) &&
        (!att.group_meeting_id || readyMeetingIds.has(att.group_meeting_id)))
      .map((att) => {
        const teacher = teacherMap.get(att.teacher_id);
        const log = logMap.get(att.id);
        const supervisorName = teacher?.supervisor_id ? (usersMap.get(teacher.supervisor_id) || 'Senior Teacher') : 'Owner';
        const approverName = att.approved_by ? (usersMap.get(att.approved_by) || 'Supervisor') : null;

        return {
          kind: 'journal' as const,
          id: att.id,
          date: att.date,
          check_in: att.check_in,
          check_out: att.check_out,
          duration_minutes: att.duration_minutes,
          group_meeting_id: att.group_meeting_id ?? null,
          honor_amount: att.honor_amount ?? null,
          status: att.status || (log ? 'PendingApproval' : 'CheckIn'),
          approved_by: att.approved_by || null,
          approver_name: approverName,
          approved_at: att.approved_at || null,
          approval_notes: att.approval_notes || log?.rejection_reason || null,
          created_at: att.created_at,
          updated_at: att.updated_at,

          teacher: {
            id: teacher?.id || att.teacher_id,
            name: teacher?.name || 'Teacher',
            photo_url: teacher?.photo_url || '',
            phone: teacher?.phone || '',
            session_rate: teacher?.session_rate || 20000,
            supervisor_id: teacher?.supervisor_id || null,
            supervisor_name: supervisorName
          },

          student: {
            id: att.students?.id || att.student_id,
            name: att.students?.name || 'Student',
            grade: att.students?.grade || 'Elementary',
            avatar_url: att.students?.avatar_url || ''
          },

          session_log: log ? {
            id: log.id,
            session_number: log.session_number || 1,
            activities: log.activities || log.materi_ajar || '',
            notes: log.results_recommendations || log.notes || log.catatan_progress || '',
            photo_url: log.photo_url || '',
            approval_status: log.approval_status || att.status,
            rejection_reason: log.rejection_reason || att.approval_notes || '',
            created_at: log.created_at,
            updated_at: log.updated_at
          } : null
        };
      });

    // Also include any standalone session logs for allowed teachers not yet in attendanceRecords
    const standaloneItems = standaloneData.map(({ record }) => record)
      .filter(hasEvaluation)
      .map((log) => {
        const teacher = teacherMap.get(log.teacher_id);
        const supervisorName = teacher?.supervisor_id ? (usersMap.get(teacher.supervisor_id) || 'Senior Teacher') : 'Owner';
        const approverName = log.approver_id ? (usersMap.get(log.approver_id) || 'Supervisor') : null;

        return {
          kind: 'journal' as const,
          id: log.attendance_id || log.id,
          date: log.session_date,
          check_in: log.start_time || '14:00',
          check_out: log.end_time || '15:00',
          duration_minutes: 60,
          status: log.approval_status || 'PendingApproval',
          approved_by: log.approver_id || null,
          approver_name: approverName,
          approved_at: log.approved_at || null,
          approval_notes: log.rejection_reason || null,
          created_at: log.created_at,
          updated_at: log.updated_at,

          teacher: {
            id: teacher?.id || log.teacher_id,
            name: teacher?.name || 'Teacher',
            photo_url: teacher?.photo_url || '',
            phone: teacher?.phone || '',
            session_rate: teacher?.session_rate || log.session_fee || 20000,
            supervisor_id: teacher?.supervisor_id || null,
            supervisor_name: supervisorName
          },

          student: {
            id: log.students?.id || log.student_id,
            name: log.students?.name || 'Student',
            grade: log.students?.grade || 'Elementary',
            avatar_url: log.students?.avatar_url || ''
          },

          session_log: {
            id: log.id,
            session_number: log.session_number || 1,
            activities: log.activities || log.materi_ajar || '',
            notes: log.results_recommendations || log.notes || log.catatan_progress || '',
            photo_url: log.photo_url || '',
            approval_status: log.approval_status || 'PendingApproval',
            rejection_reason: log.rejection_reason || '',
            created_at: log.created_at,
            updated_at: log.updated_at
          }
        };
      });

    const evaluationsByMeeting = new Map<string, typeof allItems>();
    for (const item of allItems) {
      if (!item.group_meeting_id) continue;
      const evaluations = evaluationsByMeeting.get(item.group_meeting_id) ?? [];
      evaluations.push(item);
      evaluationsByMeeting.set(item.group_meeting_id, evaluations);
    }
    const groupItems = meetings
      .filter((meeting) => meeting.can_approve && meeting.honor_amount !== null &&
        (meeting.approved_at || readyMeetingIds.has(meeting.id)) &&
        (!supervisorIdFilter || supervisorIdFilter === 'all' ||
          teacherMap.get(meeting.teacher_id)?.supervisor_id === supervisorIdFilter))
      .map((meeting) => {
        const evaluations = evaluationsByMeeting.get(meeting.id) ?? [];
        const latestEvaluationCreatedAt = evaluations.reduce((latest, item) => {
          const createdAt = Date.parse(item.session_log?.created_at ?? item.created_at);
          return Number.isFinite(createdAt) ? Math.max(latest, createdAt) : latest;
        }, -Infinity);
        const status = meeting.approved_at ? 'Valid'
          : evaluations.some((item) => item.status === 'PendingApproval') ? 'PendingApproval'
          : evaluations.some((item) => item.status === 'NeedRevision') ? 'NeedRevision'
          : evaluations.some((item) => item.status === 'Invalid') ? 'Invalid'
          : 'PendingApproval';
        return {
          kind: 'group_meeting' as const,
          id: meeting.id,
          date: meeting.meeting_date,
          created_at: Number.isFinite(latestEvaluationCreatedAt)
            ? new Date(latestEvaluationCreatedAt).toISOString()
            : meeting.meeting_date,
          check_in: meeting.start_time,
          title: meeting.title,
          honor_amount: meeting.honor_amount,
          approved_at: meeting.approved_at,
          status,
          paid: meeting.paid,
          students: meeting.students,
          evaluations,
          teacher: {
            id: meeting.teacher_id,
            name: meeting.teacher_name,
            photo_url: teacherMap.get(meeting.teacher_id)?.photo_url
          }
        };
      });

    const combinedItems = [...allItems.filter((item) => !item.group_meeting_id), ...standaloneItems, ...groupItems]
      .sort((a, b) => {
        const createdAt = (item: typeof a) => Date.parse(
          ('session_log' in item ? item.session_log?.created_at : undefined) ?? item.created_at ?? item.date,
        );
        return createdAt(b) - createdAt(a) || b.date.localeCompare(a.date) || a.id.localeCompare(b.id);
      });
    // 8. Calculate status statistics
    const pendingCount = combinedItems.filter((i) => i.status === 'PendingApproval').length;
    const revisionCount = combinedItems.filter((i) => i.status === 'NeedRevision').length;
    const validCount = combinedItems.filter((i) => i.status === 'Valid' || i.status === 'ManualVerified').length;
    const invalidCount = combinedItems.filter((i) => i.status === 'Invalid').length;
    const totalCount = combinedItems.length;

    // 9. Filter by statusParam
    let filteredResult = combinedItems;
    if (statusParam === 'pending' || statusParam === 'PendingApproval') {
      filteredResult = combinedItems.filter((i) => i.status === 'PendingApproval');
    } else if (statusParam === 'revision' || statusParam === 'NeedRevision') {
      filteredResult = combinedItems.filter((i) => i.status === 'NeedRevision');
    } else if (statusParam === 'valid' || statusParam === 'Valid') {
      filteredResult = combinedItems.filter((i) => i.status === 'Valid' || i.status === 'ManualVerified');
    } else if (statusParam === 'invalid' || statusParam === 'Invalid') {
      filteredResult = combinedItems.filter((i) => i.status === 'Invalid');
    }

    return apiSuccess(filteredResult, {
      meta: {
        counts: {
          pending: pendingCount,
          revision: revisionCount,
          valid: validCount,
          invalid: invalidCount,
          total: totalCount
        },
        supervisees: isOwner ? undefined : allowedTeacherIds,
        message: !isOwner && !allowedTeacherIds.length && !groupItems.length
          ? 'There are no sessions to review for this period.' : undefined
      }
    });
  } catch (error) {
    return handleApiError(error, {
      context: 'GET /api/approval',
      message: 'Failed to load evaluation approvals.',
      database: true,
      databaseMessage: 'The database is temporarily unavailable. Try again shortly.',
    });
  }
}
