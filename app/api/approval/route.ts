import { NextResponse } from 'next/server';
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

// GET /api/approval - Fetch session reports for approval scoped by supervisor hierarchy
export async function GET(request: Request) {
  if (!isSupabaseConfigured) {
    return NextResponse.json({
      success: true,
      data: [],
      counts: { pending: 0, revision: 0, valid: 0, invalid: 0, total: 0 },
      source: 'mock'
    });
  }

  try {
    const { searchParams } = new URL(request.url);
    const statusParam = searchParams.get('status') || 'all'; // 'PendingApproval' | 'Valid' | 'Invalid' | 'all'
    const month = searchParams.get('month'); // e.g. '2026-11'
    const teacherIdFilter = searchParams.get('teacher_id');
    const supervisorIdFilter = searchParams.get('supervisor_id');
    if (month && month !== 'all' && !/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) {
      return NextResponse.json({ success: false, error: 'Pilih periode yang valid.' }, { status: 400 });
    }

    const client = await getSessionClient();
    const { data: auth } = await client?.auth.getUser() ?? {};
    if (!client || !auth?.user) {
      return NextResponse.json({ success: false, error: 'Silakan masuk kembali untuk membuka Approval Evaluasi.' }, { status: 401 });
    }

    const { data: userRecord, error: profileError } = await client.from('users')
      .select('id, auth_user_id, email, category, role_id, status')
      .eq('auth_user_id', auth.user.id)
      .maybeSingle();
    if (profileError) throw profileError;
    if (!userRecord || userRecord.status !== 'Aktif') {
      return NextResponse.json({ success: false, error: 'Akun aktif diperlukan untuk membuka Approval Evaluasi.' }, { status: 403 });
    }

    const isOwner = userRecord.category === 'Pemilik' ||
      userRecord.role_id === '11111111-1111-1111-1111-000000000001';
    if (!isOwner && !(userRecord.role_id && await checkServerPermission(userRecord.role_id, 'presensi:approve', client))) {
      return NextResponse.json({ success: false, error: 'Anda tidak memiliki izin untuk membuka Approval Evaluasi.' }, { status: 403 });
    }

    // 2. Fetch all teachers to resolve supervisor hierarchies and user mappings
    const { data: allTeachers, error: teacherError } = await client
      .from('teachers')
      .select('id, user_id, name, email, photo_url, phone, session_rate, supervisor_id');

    if (teacherError) throw teacherError;
    const teachersList = allTeachers ?? [];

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

    // 4. Query attendance records for allowed teachers
    let attQuery = client
      .from('attendance_records')
      .select('*, students(id, name, grade, avatar_url)')
      .in('teacher_id', allowedTeacherIds)
      .order('date', { ascending: false })
      .order('created_at', { ascending: false });

    // Calculate valid month date boundaries without out-of-range errors (e.g. Nov 31 -> Nov 30)
    let startDate: string | null = null;
    let endDate: string | null = null;
    if (month && month !== 'all') {
      const parts = month.split('-');
      const y = parseInt(parts[0], 10);
      const m = parseInt(parts[1], 10);
      if (!isNaN(y) && !isNaN(m)) {
        const lastDay = new Date(y, m, 0).getDate();
        startDate = `${month}-01`;
        endDate = `${month}-${String(lastDay).padStart(2, '0')}`;
      }
    }

    if (startDate && endDate) {
      attQuery = attQuery.gte('date', startDate).lte('date', endDate);
    }

    const [initialAttendanceResult, groupResult] = await Promise.all([
      allowedTeacherIds.length ? attQuery : { data: [], error: null },
      client.rpc('list_group_meetings', {
        target_month: startDate,
        target_teacher: teacherIdFilter && teacherIdFilter !== 'all' ? teacherIdFilter : null
      })
    ]);
    const { data: attendanceData, error: attError } = initialAttendanceResult;
    if (groupResult.error) throw groupResult.error;

    if (attError) {
      console.warn('Approval attendance query error:', attError.message);
      return NextResponse.json({ success: false, error: attError.message }, { status: 400 });
    }

    const meetings = (groupResult.data ?? []) as GroupMeetingForReview[];
    const attendanceRecords: Record<string, any>[] = attendanceData ?? [];
    const knownAttendanceIds = new Set(attendanceRecords.map((attendance) => attendance.id));
    const missingGroupAttendanceIds = meetings.filter((meeting) => meeting.can_approve)
      .flatMap((meeting) => meeting.students.flatMap(({ attendance_id }) =>
        attendance_id && !knownAttendanceIds.has(attendance_id) ? [attendance_id] : []));
    if (missingGroupAttendanceIds.length) {
      const { data, error } = await client.from('attendance_records')
        .select('*, students(id, name, grade, avatar_url)').in('id', missingGroupAttendanceIds);
      if (error) throw error;
      attendanceRecords.push(...(data ?? []));
    }
    const attIds = attendanceRecords.map((a: any) => a.id);
    const journalAttendanceIds = [...new Set([
      ...attIds,
      ...meetings.filter((meeting) => meeting.can_approve || allowedTeacherIds.includes(meeting.teacher_id))
        .flatMap((meeting) => meeting.students.flatMap((student) => student.attendance_id ? [student.attendance_id] : []))
    ])];

    // 5. Query session logs for these attendance records AND for allowed teachers
    let sessionLogs: any[] = [];
    if (journalAttendanceIds.length > 0) {
      const { data: logData, error: logError } = await client
        .from('learning_sessions')
        .select('*')
        .eq('kind', 'journal')
        .in('attendance_id', journalAttendanceIds);
      if (logError) throw logError;
      sessionLogs = logData || [];
    }

    // Also fetch standalone session logs that might not have matching attendance records
    let standaloneLogQuery = client
      .from('learning_sessions')
      .select('*, students!fk_session_logs_student(id, name, grade, avatar_url)')
      .eq('kind', 'journal')
      .is('attendance_id', null)
      .in('teacher_id', allowedTeacherIds);
    if (startDate && endDate) {
      standaloneLogQuery = standaloneLogQuery.gte('session_date', startDate).lte('session_date', endDate);
    }
    const { data: standaloneData, error: standaloneError } = allowedTeacherIds.length
      ? await standaloneLogQuery : { data: [], error: null };
    if (standaloneError) throw standaloneError;
    const logMap = new Map<string, any>();
    sessionLogs.filter(hasEvaluation).forEach((journal) => logMap.set(journal.attendance_id, journal));
    const readyMeetingIds = new Set(meetings.filter((meeting) => {
      const present = meeting.students.filter((student) => student.attendance_id !== null);
      return present.length > 0 && present.every((student) => {
        if (!student.attendance_id) return false;
        const journal = logMap.get(student.attendance_id);
        return journal?.teacher_id === meeting.teacher_id && journal?.student_id === student.id &&
          journal?.session_date === meeting.meeting_date;
      });
    }).map((meeting) => meeting.id));

    // 6. Query approver users to show approver names
    const approverIds = Array.from(
      new Set(attendanceRecords.map((a: any) => a.approved_by).filter(Boolean))
    );
    const supervisorUserIds = Array.from(
      new Set(teachersList.map((t) => t.supervisor_id).filter(Boolean))
    );
    const userIdsToFetch = Array.from(new Set([...approverIds, ...supervisorUserIds]));

    const usersMap = new Map<string, string>();
    if (userIdsToFetch.length > 0) {
      const { data: usersData } = await client
        .from('users')
        .select('id, auth_user_id, full_name')
        .in('id', userIdsToFetch);
      (usersData || []).forEach((u: any) => {
        if (u.id) usersMap.set(u.id, u.full_name);
        if (u.auth_user_id) usersMap.set(u.auth_user_id, u.full_name);
      });
    }

    const teacherMap = new Map(teachersList.map((t) => [t.id, t]));

    // 7. Format and merge approval data
    const allItems = attendanceRecords
      .filter((att: any) => logMap.has(att.id) &&
        (!att.group_meeting_id || readyMeetingIds.has(att.group_meeting_id)))
      .map((att: any) => {
        const teacher = teacherMap.get(att.teacher_id);
        const log = logMap.get(att.id);
        const supervisorName = teacher?.supervisor_id ? (usersMap.get(teacher.supervisor_id) || 'Guru Senior') : 'Pemilik Utama';
        const approverName = att.approved_by ? (usersMap.get(att.approved_by) || 'Atasan') : null;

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
            name: teacher?.name || 'Guru Pengajar',
            photo_url: teacher?.photo_url || '',
            phone: teacher?.phone || '',
            session_rate: teacher?.session_rate || 20000,
            supervisor_id: teacher?.supervisor_id || null,
            supervisor_name: supervisorName
          },

          student: {
            id: att.students?.id || att.student_id,
            name: att.students?.name || 'Siswa Bimbingan',
            grade: att.students?.grade || 'SD',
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
    const standaloneItems = (standaloneData || [])
      .filter(hasEvaluation)
      .map((log: any) => {
        const teacher = teacherMap.get(log.teacher_id);
        const supervisorName = teacher?.supervisor_id ? (usersMap.get(teacher.supervisor_id) || 'Guru Senior') : 'Pemilik Utama';
        const approverName = log.approver_id ? (usersMap.get(log.approver_id) || 'Atasan') : null;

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
            name: teacher?.name || 'Guru Pengajar',
            photo_url: teacher?.photo_url || '',
            phone: teacher?.phone || '',
            session_rate: teacher?.session_rate || log.session_fee || 20000,
            supervisor_id: teacher?.supervisor_id || null,
            supervisor_name: supervisorName
          },

          student: {
            id: log.students?.id || log.student_id,
            name: log.students?.name || 'Siswa Bimbingan',
            grade: log.students?.grade || 'SD',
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
        const status = meeting.approved_at ? 'Valid'
          : evaluations.some((item) => item.status === 'PendingApproval') ? 'PendingApproval'
          : evaluations.some((item) => item.status === 'NeedRevision') ? 'NeedRevision'
          : evaluations.some((item) => item.status === 'Invalid') ? 'Invalid'
          : 'PendingApproval';
        return {
          kind: 'group_meeting' as const,
          id: meeting.id,
          date: meeting.meeting_date,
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
      .sort((a, b) => b.date.localeCompare(a.date));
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

    return NextResponse.json({
      success: true,
      data: filteredResult,
      counts: {
        pending: pendingCount,
        revision: revisionCount,
        valid: validCount,
        invalid: invalidCount,
        total: totalCount
      },
      supervisees: !isOwner ? allowedTeacherIds : undefined,
      message: !isOwner && !allowedTeacherIds.length && !groupItems.length
        ? 'Belum ada sesi yang dapat ditinjau untuk periode ini.' : undefined
    });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}

