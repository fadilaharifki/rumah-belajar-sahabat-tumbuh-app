import { sql } from 'drizzle-orm';
import { apiError, apiSuccess } from '@/lib/api-response';
import { endGroupSchedule } from '../group';
import { runScheduleRequest } from '../permissions';
import { changePrivateSchedule, deletePrivateSchedule, isScheduleId, readPrivateSchedule, readScheduleBody } from '../private';

type RouteContext = { params: Promise<{ id: string }> };

export async function PUT(request: Request, { params }: RouteContext) {
  const { id } = await params;
  const body = await readScheduleBody(request);
  if (!body || !isScheduleId(id)) return apiError('VALIDATION_ERROR', 'Invalid schedule ID or body.');

  const category = new URL(request.url).searchParams.get('category') ?? body.category ?? 'private';
  if (category === 'group') {
    return apiError('METHOD_NOT_ALLOWED', 'Group schedules cannot be edited.', { Allow: 'DELETE' });
  }
  if (category !== 'private') return apiError('VALIDATION_ERROR', 'Invalid schedule category.');

  return runScheduleRequest('update', async (_client, userId) => {
    const fields = readPrivateSchedule(body);
    if (!fields) return apiError('VALIDATION_ERROR', 'Provide valid fields to update the schedule.');
    const assignments = sql.join(
      Object.entries(fields).map(([column, value]) => sql`${sql.identifier(column)} = ${value}`),
      sql`, `,
    );
    const data = await changePrivateSchedule(userId, sql`
      update public.schedules set ${assignments} where id = ${id} and category = 'private' returning *
    `);
    return data ? apiSuccess(data) : apiError('NOT_FOUND', 'Private schedule not found.');
  });
}

export async function DELETE(request: Request, { params }: RouteContext) {
  const { id } = await params;
  if (!isScheduleId(id)) return apiError('VALIDATION_ERROR', 'Invalid schedule ID.');

  const category = new URL(request.url).searchParams.get('category') ?? 'private';
  if (category === 'group') return endGroupSchedule(id);
  if (category !== 'private') return apiError('VALIDATION_ERROR', 'Invalid schedule category.');

  return runScheduleRequest('delete', async (_client, userId) => {
    const data = await deletePrivateSchedule(userId, id);
    return data ? apiSuccess(data) : apiError('NOT_FOUND', 'Private schedule not found.');
  });
}
