import { sql, type SQL } from 'drizzle-orm';
import { getDatabase } from '@/lib/database';
import { scheduleWeekdays, toApiWeekday, type ScheduleWeekday } from '@/lib/schedule-values';

const uuidPattern = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
export const isScheduleId = (value: unknown): value is string => typeof value === 'string' && uuidPattern.test(value);

type ScheduleRow = {
  id: string;
  teacher_id: string;
  teacher_name: string;
  teacher_photo: string;
  teacher_phone: string;
  student_id: string;
  student_name: string;
  student_grade: string;
  student_avatar: string;
  day_of_week: string;
  start_time: string;
  end_time: string;
  room: string;
  status: string;
};

const fields = sql`
  s.id, s.teacher_id, s.student_id, s.day_of_week,
  left(s.start_time::text, 5) as start_time, left(s.end_time::text, 5) as end_time,
  coalesce(nullif(s.room, ''), 'Ruang Utama') as room, s.status::text as status,
  coalesce(nullif(t.name, ''), 'Guru Pengajar') as teacher_name,
  coalesce(nullif(t.photo_url, ''), u.avatar_url, '') as teacher_photo,
  coalesce(t.phone, '') as teacher_phone,
  coalesce(nullif(st.name, ''), 'Siswa Bimbingan') as student_name,
  coalesce(nullif(st.grade, ''), 'SD') as student_grade,
  coalesce(st.avatar_url, '') as student_avatar
`;
const joins = sql`
  left join public.teachers t on t.id = s.teacher_id
  left join public.users u on u.id = t.user_id
  left join public.students st on st.id = s.student_id
`;

function formatSchedule(row: ScheduleRow) {
  return {
    ...row,
    day_of_week: toApiWeekday(row.day_of_week),
    status: row.status === 'Nonaktif' ? 'inactive' : 'active',
  };
}

type Transaction = Parameters<Parameters<ReturnType<typeof getDatabase>['transaction']>[0]>[0];

function withScheduleSession<T>(userId: string, query: (tx: Transaction) => Promise<T>) {
  return getDatabase().transaction(async (tx) => {
    // Apply the same RLS policies as the authenticated Supabase request.
    await tx.execute(sql`set local role authenticated`);
    await tx.execute(sql`select set_config('request.jwt.claims', ${JSON.stringify({ sub: userId, role: 'authenticated' })}, true)`);
    return query(tx);
  });
}

export function listPrivateSchedules(userId: string) {
  return withScheduleSession(userId, async (tx) => {
    const rows = await tx.execute<ScheduleRow>(sql`
      select ${fields} from public.schedules s ${joins}
      where s.category = 'private'
        and not coalesce(st.is_deleted, false) and st.deleted_at is null
        and st.status is distinct from 'inactive'
      order by s.start_time, s.id
    `);
    return rows.map(formatSchedule);
  });
}

export function changePrivateSchedule(userId: string, change: SQL) {
  return withScheduleSession(userId, async (tx) => {
    const [row] = await tx.execute<ScheduleRow>(sql`
      with changed as (${change})
      select ${fields} from changed s ${joins}
    `);
    return row && formatSchedule(row);
  });
}

export function deletePrivateSchedule(userId: string, id: string) {
  return withScheduleSession(userId, async (tx) => {
    const [row] = await tx.execute<{ id: string }>(sql`
      delete from public.schedules where category = 'private' and id = ${id} returning id
    `);
    return row;
  });
}

const isTime = (value: unknown): value is string =>
  typeof value === 'string' && /^(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d)?$/.test(value);

export async function readScheduleBody(request: Request): Promise<Record<string, unknown> | null> {
  const body = await request.json().catch(() => null);
  return body && typeof body === 'object' && !Array.isArray(body) ? body : null;
}

export function readPrivateSchedule(body: Record<string, unknown>, create = false) {
  const { teacher_id, student_id, day_of_week, start_time, end_time, room, status } = body;
  const values: Record<string, string> = {};
  if (create || teacher_id !== undefined) {
    if (!isScheduleId(teacher_id)) return null;
    values.teacher_id = teacher_id;
  }
  if (create || student_id !== undefined) {
    if (!isScheduleId(student_id)) return null;
    values.student_id = student_id;
  }
  if (create || day_of_week !== undefined) {
    if (typeof day_of_week !== 'string' || !Object.hasOwn(scheduleWeekdays, day_of_week)) return null;
    values.day_of_week = scheduleWeekdays[day_of_week as ScheduleWeekday];
  }
  if (create || start_time !== undefined) {
    if (!isTime(start_time)) return null;
    values.start_time = start_time;
  }
  if (create || end_time !== undefined) {
    if (!isTime(end_time)) return null;
    values.end_time = end_time;
  }
  if (room !== undefined) {
    if (typeof room !== 'string' || room.length > 100) return null;
    values.room = room || 'Ruang Utama';
  }
  if (status !== undefined) {
    if (status !== 'active' && status !== 'inactive') return null;
    values.status = status === 'active' ? 'Aktif' : 'Nonaktif';
  }
  return Object.keys(values).length ? values : null;
}
