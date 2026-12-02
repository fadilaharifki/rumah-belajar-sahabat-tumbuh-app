import { sql } from 'drizzle-orm';
import { apiError, apiPaginated, apiSuccess, readPagination } from '@/lib/api-response';
import { getDatabase } from '@/lib/database';
import { isGroupId, groupRpcError, runGroupRequest } from './shared';

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const paginated = params.has('page') || params.has('pageSize');
  const pagination = paginated ? readPagination(params) : null;
  if (paginated && !pagination) return apiError('VALIDATION_ERROR', 'Invalid page or page size.');

  return runGroupRequest('GET /api/groups', 'read', async () => {
    if (!process.env.DATABASE_URL) {
      return apiError('DATABASE_UNAVAILABLE', 'The database connection is not configured.');
    }
    const db = getDatabase();
    const from = sql`
      from public.learning_groups groups
      join public.teachers teacher on teacher.id = groups.teacher_id
    `;
    if (params.get('view') === 'options') {
      const rows = await db.execute(sql`
        select groups.id, groups.title, teacher.name as teacher_name
        ${from} where groups.archived_at is null
        order by groups.title, teacher.name, groups.id
      `);
      return apiSuccess(Array.from(rows));
    }
    return db.transaction(async (tx) => {
      const rows = await tx.execute(sql`
        select groups.id, teacher.name as teacher_name, groups.title, groups.honor_amount::float8,
          coalesce(roster.students, '[]'::jsonb) as students,
          coalesce(slots.weekly_slots, '[]'::jsonb) as weekly_slots
        ${from}
        cross join lateral (
          select jsonb_agg(jsonb_build_object(
            'id', student.id, 'name', student.name,
            'starts_on', case when isfinite(member.effective_from) then member.effective_from::date end,
            'ends_on', member.effective_until::date,
            'active', member.effective_from <= now() at time zone 'Asia/Jakarta'
          ) order by student.name, student.id, member.effective_from) as students
          from public.learning_group_members member
          join public.students student on student.id = member.student_id and not student.is_deleted
          where member.group_id = groups.id
            and (member.effective_until is null or member.effective_until > now() at time zone 'Asia/Jakarta')
        ) roster
        cross join lateral (
          select jsonb_agg(jsonb_build_object('day', schedule.day_of_week, 'time', schedule.start_time)
            order by array_position(public.schedule_weekdays(), schedule.day_of_week::text),
              schedule.start_time) as weekly_slots
          from public.schedules schedule
          where schedule.group_id = groups.id and schedule.ends_on is null
        ) slots
        where groups.archived_at is null
        order by groups.title, teacher.name, groups.id
        ${pagination ? sql`limit ${pagination.pageSize} offset ${pagination.offset}` : sql.empty()}
      `);
      if (!pagination) return apiSuccess(Array.from(rows));

      const [count] = await tx.execute<{ total: number }>(sql`
        select count(*)::int as total ${from} where groups.archived_at is null
      `);
      return apiPaginated(Array.from(rows), { ...pagination, total: count.total });
    }, { isolationLevel: 'repeatable read', accessMode: 'read only' });
  });
}

export async function POST(request: Request) {
  const context = 'POST /api/groups';
  return runGroupRequest(context, 'create', async (client) => {
    const { teacherId, title, honor, students } = await request.json().catch(() => null) ?? {};
    if (!isGroupId(teacherId) || typeof title !== 'string' || !title.trim() || title.trim().length > 100 ||
        typeof honor !== 'number' || !Number.isFinite(honor) || honor < 0 || honor > 9999999999.99 ||
        !/^\d+(?:\.\d{1,2})?$/.test(String(honor)) || !Array.isArray(students) ||
        !students.every(isGroupId) || new Set(students.map((id) => id.toLowerCase())).size !== students.length || students.length < 2) {
      return apiError('VALIDATION_ERROR', 'Enter a group name, teacher, honor amount, and at least two distinct active students.');
    }
    const { data, error } = await client.rpc('create_learning_group', {
      target_teacher: teacherId, group_title: title.trim(), amount: honor, roster: students,
    });
    return error ? groupRpcError(error, context) : apiSuccess({ id: data }, { status: 201 });
  });
}
