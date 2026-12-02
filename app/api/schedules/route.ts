import { sql } from 'drizzle-orm';
import { apiError, apiSuccess } from '@/lib/api-response';
import { createGroupSchedule, listGroupSchedules, listGroupScheduleOptions } from './group';
import { runScheduleRequest } from './permissions';
import { changePrivateSchedule, listPrivateSchedules, readPrivateSchedule, readScheduleBody } from './private';

export async function GET(request: Request) {
  const query = new URL(request.url).searchParams;
  const category = query.get('category') ?? 'private';
  if (category === 'group') {
    return query.get('view') === 'options' ? listGroupScheduleOptions() : listGroupSchedules();
  }
  if (category !== 'private') return apiError('VALIDATION_ERROR', 'Invalid schedule category.');

  return runScheduleRequest('read', async (_client, userId) =>
    apiSuccess(await listPrivateSchedules(userId)), { allowAttendance: true });
}

export async function POST(request: Request) {
  const body = await readScheduleBody(request);
  if (!body) return apiError('VALIDATION_ERROR', 'Invalid schedule body.');
  const category = body.category === undefined ? 'private' : body.category;
  if (category === 'group') return createGroupSchedule(body);
  if (category !== 'private') return apiError('VALIDATION_ERROR', 'Invalid schedule category.');

  return runScheduleRequest('create', async (_client, userId) => {
    const fields = readPrivateSchedule(body, true);
    if (!fields) return apiError('VALIDATION_ERROR', 'Check the teacher, student, weekday, times, room, and status.');
    const columns = sql.join(Object.keys(fields).map(sql.identifier), sql`, `);
    const values = sql.join(Object.values(fields).map((value) => sql`${value}`), sql`, `);
    const data = await changePrivateSchedule(userId, sql`
      insert into public.schedules (category, ${columns}) values ('private', ${values}) returning *
    `);
    return apiSuccess(data, { status: 201 });
  });
}
