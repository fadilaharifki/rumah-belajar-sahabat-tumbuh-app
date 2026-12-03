import { after } from 'next/server';
import { runReportDraftsSafely } from '@/lib/learning-report-drafts';
import { sql } from 'drizzle-orm';
import { apiError, apiSuccess } from '@/lib/api-response';
import { deleteGroupAttendance, isId, updateGroupMeeting } from '../group';
import { attendanceScope, can, isTime, readBody, runAttendance } from '../shared';

export const maxDuration = 60;

type Context = { params: Promise<{ id: string }> };
type Target = { id: string; user_id: string | null; supervisor_id: string | null; group_meeting_id: string | null };
const reviewStatuses = ['Valid', 'Invalid', 'NeedRevision', 'PendingApproval', 'ManualVerified'];

export async function PUT(request: Request, { params }: Context) {
  const { id } = await params;
  const body = await readBody(request);
  if (!isId(id) || !body) return apiError('VALIDATION_ERROR', 'Invalid attendance ID or body.');

  const { status, approval_notes: notes, check_in: checkIn, check_out: checkOut, duration_minutes: duration } = body;
  const changesTime = checkIn !== undefined || checkOut !== undefined || duration !== undefined;
  if ((status !== undefined && (typeof status !== 'string' || !reviewStatuses.includes(status))) ||
      (notes != null && (typeof notes !== 'string' || notes.length > 2000)) ||
      (checkIn !== undefined && !isTime(checkIn)) || (checkOut != null && !isTime(checkOut)) ||
      (duration != null && (typeof duration !== 'number' || !Number.isInteger(duration) || duration < 0 || duration > 2147483647)) ||
      (status === undefined && !changesTime)) {
    return apiError('VALIDATION_ERROR', 'Provide valid attendance or review fields.');
  }

  const response = await runAttendance(status === 'ManualVerified' ? ['update', 'approve'] : status ? ['approve'] : ['update'], async (tx, actor) => {
    const [attendance] = await tx.execute<Target>(sql`
      select a.id, a.group_meeting_id, t.user_id, t.supervisor_id
      from public.attendance_records a left join public.teachers t on t.id = a.teacher_id
      where a.id = ${id}
    `);
    if (attendance?.group_meeting_id) {
      if (!status || changesTime) return apiError('VALIDATION_ERROR', 'Use the group meeting to edit group attendance.');
      return updateGroupMeeting({
        id: attendance.group_meeting_id,
        review: { attendanceIds: [id], status: status === 'ManualVerified' ? 'Valid' : status, notes: notes ?? undefined },
      });
    }

    const [journal] = attendance ? [] : await tx.execute<Target>(sql`
      select l.id, t.user_id, t.supervisor_id
      from public.learning_sessions l left join public.teachers t on t.id = l.teacher_id
      where l.kind = 'journal' and l.id = ${id}
    `);
    const target = attendance ?? journal;
    if (!target) return apiError('NOT_FOUND', 'Attendance or journal not found.');

    const identities = [actor.id, actor.auth_user_id];
    if (status) {
      if (target.user_id && identities.includes(target.user_id)) {
        return apiError('FORBIDDEN', 'You cannot review your own evaluation.');
      }
      const reviewer = can(actor, 'approve') && target.supervisor_id && identities.includes(target.supervisor_id);
      const manualVerifier = status === 'ManualVerified' && can(actor, 'update') && actor.category === 'Staff';
      if (!actor.owner && !reviewer && !manualVerifier) {
        return apiError('FORBIDDEN', 'You do not have permission to review this evaluation.');
      }
    }

    if (changesTime && (!attendance || (status && !can(actor, 'update')) ||
        (!actor.owner && (actor.category === 'Wali' || (actor.category === 'Guru' && (!target.user_id || !identities.includes(target.user_id))))))) {
      return apiError('FORBIDDEN', 'You do not have permission to edit this attendance.');
    }

    const approvedAt = new Date().toISOString();
    const journalStatus = status === 'ManualVerified' ? 'Valid' : status;
    const journalUpdate = sql`
      approval_status = ${journalStatus},
      verified = ${journalStatus === 'Valid'},
      approver_id = ${actor.id},
      approved_at = ${approvedAt},
      rejection_reason = case when ${journalStatus}::text in ('Invalid', 'NeedRevision')
        then coalesce(${notes ?? null}, rejection_reason) else rejection_reason end
    `;
    if (journal && status) {
      const [updated] = await tx.execute(sql`
        update public.learning_sessions set ${journalUpdate}
        where kind = 'journal' and id = ${journal.id} returning *
      `);
      return updated ? apiSuccess(updated) : apiError('NOT_FOUND', 'Journal not found.');
    }

    const changes = [];
    if (status) {
      changes.push(sql`status = ${status}`, sql`approved_by = ${actor.id}`);
      if (status !== 'PendingApproval') changes.push(sql`approved_at = ${approvedAt}`);
    }
    if (notes !== undefined) changes.push(sql`approval_notes = ${notes}`);
    if (checkIn !== undefined) changes.push(sql`check_in = ${checkIn}`);
    if (checkOut !== undefined) changes.push(sql`check_out = ${checkOut}`);
    if (duration !== undefined) changes.push(sql`duration_minutes = ${duration}`);

    const [updated] = await tx.execute(sql`
      update public.attendance_records set ${sql.join(changes, sql`, `)}
      where id = ${id} and group_meeting_id is null returning *
    `);
    if (!updated) return apiError('NOT_FOUND', 'Attendance not found.');
    if (status) {
      await tx.execute(sql`
        update public.learning_sessions set ${journalUpdate}
        where kind = 'journal' and attendance_id = ${id}
      `);
    }
    return apiSuccess(updated);
  });
  if (response.ok && (status === 'Valid' || status === 'ManualVerified')) after(() => runReportDraftsSafely());
  return response;
}

export async function DELETE(request: Request, { params }: Context) {
  const { id } = await params;
  if (!isId(id)) return apiError('VALIDATION_ERROR', 'Invalid attendance ID.');
  const category = new URL(request.url).searchParams.get('category') ?? 'private';
  if (category === 'group') return deleteGroupAttendance(id);
  if (category !== 'private') return apiError('VALIDATION_ERROR', 'Invalid attendance category.');

  return runAttendance(['delete'], async (tx, actor) => {
    const [attendance] = await tx.execute<{ group_meeting_id: string | null }>(sql`
      select a.group_meeting_id
      from public.attendance_records a
      left join public.teachers t on t.id = a.teacher_id
      left join public.students st on st.id = a.student_id
      where a.id = ${id} and ${attendanceScope(actor)}
    `);
    if (!attendance) return apiError('NOT_FOUND', 'Attendance not found.');
    if (attendance.group_meeting_id) return deleteGroupAttendance(attendance.group_meeting_id, id);

    const [deleted] = await tx.execute(sql`
      delete from public.attendance_records where id = ${id} and group_meeting_id is null returning id
    `);
    return deleted ? apiSuccess(deleted) : apiError('NOT_FOUND', 'Attendance not found.');
  });
}
