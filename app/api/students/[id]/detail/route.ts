import { sql } from 'drizzle-orm';
import { apiError, apiSuccess } from '@/lib/api-response';
import { getDatabase } from '@/lib/database';
import { parentScope, runStudentRequest, studentFields, uuidPattern } from '../../shared';

type Context = { params: Promise<{ id: string }> };
const teacherFields = sql`
  coalesce(t.name, 'Teacher') as teacher_name,
  coalesce(t.photo_url, '') as teacher_photo
`;

export async function GET(_request: Request, { params }: Context) {
  return runStudentRequest('GET /api/students/[id]/detail', 'students:read', async ({ waliUserId }) => {
    const { id } = await params;
    if (!uuidPattern.test(id)) return apiError('VALIDATION_ERROR', 'Invalid student ID.');

    return getDatabase().transaction(async (tx) => {
      const [student] = await tx.execute(sql`
        select ${studentFields} from public.students s
        left join public.parents p on p.id = s.parent_id
        where s.id = ${id} ${parentScope(waliUserId)}
      `);
      if (!student) return apiError('NOT_FOUND', 'Student not found.');

      const logs = await tx.execute(sql`
        select j.id, coalesce(nullif(j.session_number, 0), 1) as session_number,
          j.session_date::text, coalesce(left(j.start_time::text, 5), '14:00') as start_time,
          coalesce(left(j.end_time::text, 5), '15:00') as end_time, j.teacher_id, j.student_id,
          ${teacherFields}, j.activities, j.results_recommendations, j.approval_status, coalesce(j.verified, true) as verified
        from public.learning_sessions j
        left join public.teachers t on t.id = j.teacher_id
        where j.kind = 'journal' and j.student_id = ${id}
        order by j.session_date desc, j.id
      `);
      const attendance = await tx.execute(sql`
        select a.id, a.date::text, ${teacherFields},
          coalesce(left(a.check_in::text, 5), '14:00') as check_in,
          coalesce(left(a.check_out::text, 5), '-') as check_out,
          coalesce(nullif(a.duration_minutes, 0), 60) as duration_minutes,
          coalesce(a.status::text, 'Valid') as status
        from public.attendance_records a
        left join public.teachers t on t.id = a.teacher_id
        where a.student_id = ${id} order by a.date desc, a.id
      `);
      const schedules = await tx.execute(sql`
        select sch.id, sch.day_of_week, ${teacherFields},
          coalesce(left(sch.start_time::text, 5), '14:00') as start_time,
          coalesce(left(sch.end_time::text, 5), '15:00') as end_time,
          coalesce(nullif(sch.room, ''), 'Main room') as room
        from public.schedules sch
        left join public.teachers t on t.id = sch.teacher_id
        where sch.category = 'private' and sch.student_id = ${id}
        order by sch.day_of_week, sch.id
      `);
      return apiSuccess({
        student, logs: Array.from(logs), attendance: Array.from(attendance), schedules: Array.from(schedules),
      });
    }, { isolationLevel: 'repeatable read', accessMode: 'read only' });
  });
}
