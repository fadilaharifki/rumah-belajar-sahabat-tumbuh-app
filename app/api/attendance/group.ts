import { after } from 'next/server';
import { runReportDraftsSafely } from '@/lib/learning-report-drafts';
import { apiError, apiSuccess } from '@/lib/api-response';
import { attendanceException, isDate, runSession } from './shared';

const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;

export function isId(value: unknown): value is string {
  return typeof value === 'string' && uuid.test(value);
}

function isRoster(value: unknown): value is string[] {
  return Array.isArray(value) && value.length > 0 && value.every(isId);
}

export function isMonth(value: unknown): value is string {
  return typeof value === 'string' && !value.startsWith('0000') && /^\d{4}-(0[1-9]|1[0-2])$/.test(value);
}

export async function listGroupMeetings(month: unknown, prepare = false) {
  return runSession(async (client) => {
    if (!isMonth(month)) {
      return apiError('VALIDATION_ERROR', 'Select a valid month.');
    }
    const targetMonth = `${month}-01`;
    if (prepare) {
      const { error } = await client.rpc('prepare_group_meetings', { target_month: targetMonth });
      if (error) return attendanceException(error);
    }
    const { data, error } = await client.rpc('list_group_meetings', { target_month: targetMonth });
    if (error) return attendanceException(error);
    return apiSuccess((data ?? []).map((meeting: Record<string, unknown>) => {
      const publicMeeting = { ...meeting };
      delete publicMeeting.honor_amount;
      return publicMeeting;
    }));
  });
}

export async function createGroupMeeting(body: Record<string, unknown>) {
  return runSession(async (client) => {
    const { teacherId, title, date, time, honor, students } = body;
    if (
      !isId(teacherId) || typeof title !== 'string' || !title.trim() || title.trim().length > 100 ||
      !isDate(date) ||
      typeof time !== 'string' || !/^([01]\d|2[0-3]):[0-5]\d$/.test(time) ||
      typeof honor !== 'number' || !Number.isFinite(honor) || honor < 0 || honor > 9999999999.99 ||
      !/^\d+(?:\.\d{1,2})?$/.test(String(honor)) || !isRoster(students) || students.length < 2
    ) {
      return apiError('VALIDATION_ERROR', 'Provide a class name, teacher, date, time, honor amount, and at least two students.');
    }
    const { data, error } = await client.rpc('create_group_meeting', {
      target_teacher: teacherId, meeting_title: title, target_date: date, target_time: time,
      amount: honor, roster: students
    });
    return error ? attendanceException(error) : apiSuccess({ id: data }, { status: 201 });
  });
}

export async function updateGroupMeeting(body: Record<string, unknown>) {
  return runSession(async (client) => {
    const { id, presentStudents, review, check_in, addStudentId } = body;
    if (!isId(id)) {
      return apiError('VALIDATION_ERROR', 'Invalid meeting ID.');
    }
    if (addStudentId !== undefined) {
      if (!isId(addStudentId)) return apiError('VALIDATION_ERROR', 'Invalid student ID.');
      const { error } = await client.rpc('add_group_meeting_guest', { target_meeting: id, target_student: addStudentId });
      return error ? attendanceException(error) : apiSuccess({ studentId: addStudentId });
    }
    if (isRoster(presentStudents)) {
      if (check_in !== undefined && (typeof check_in !== 'string' || !/^([01]\d|2[0-3]):[0-5]\d$/.test(check_in))) {
        return apiError('VALIDATION_ERROR', 'Invalid check-in time.');
      }
      const { data, error } = await client.rpc('record_group_attendance', {
        target_meeting: id,
        present_students: presentStudents,
        ...(check_in === undefined ? {} : { check_in_time: check_in })
      });
      return error ? attendanceException(error) : apiSuccess({ recorded: data });
    }
    if (review && typeof review === 'object') {
      const { attendanceIds, status, notes } = review as Record<string, unknown>;
      if (!isRoster(attendanceIds) || !['Valid', 'NeedRevision', 'Invalid'].includes(String(status)) ||
        (notes !== undefined && (typeof notes !== 'string' || notes.length > 2000)) ||
        (status === 'NeedRevision' && (typeof notes !== 'string' || !notes.trim()))) {
        return apiError('VALIDATION_ERROR', 'Select attendees and add a note when requesting revision.');
      }
      const { data, error } = await client.rpc('review_group_evaluations', {
        target_meeting: id, target_attendances: attendanceIds, review_status: status, review_notes: notes ?? null
      });
      if (error) return attendanceException(error);
      if (status === 'Valid') after(() => runReportDraftsSafely());
      return apiSuccess({ updated: data });
    }
    return apiError('VALIDATION_ERROR', 'Select attendees or provide an evaluation action.');
  });
}

export async function deleteGroupAttendance(id: string, attendanceId?: string) {
  return runSession(async (client) => {
    if (!isId(id) || (attendanceId !== undefined && !isId(attendanceId))) {
      return apiError('VALIDATION_ERROR', 'Invalid meeting or attendance ID.');
    }

    const { data, error } = await client.rpc('delete_group_attendance', {
      target_meeting: id,
      ...(attendanceId ? { target_attendance: attendanceId } : {})
    });
    if (error?.code === '22023') return apiError('CONFLICT', 'This group attendance cannot be deleted in its current state.');
    return error ? attendanceException(error) : apiSuccess({ removed: data });
  });
}
