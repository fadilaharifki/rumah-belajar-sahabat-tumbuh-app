import { toApiStatus } from '@/lib/account-api-values';
import { sql, type SQL } from 'drizzle-orm';
import { apiError, apiSuccess } from '@/lib/api-response';
import { getDatabase } from '@/lib/database';
import { getGuaranteedUniqueEmail } from '@/utils/emailUtils';
import { deleteGuru, generateGuruPassword, readGuruInput, resetGuruPassword, runGuruRequest, uuidPattern } from '../shared';

type Context = { params: Promise<{ id: string }> };
type Teacher = { id: string; user_id: string | null; email: string; name: string; phone: string; status: string };

export async function PUT(request: Request, { params }: Context) {
  return runGuruRequest('PUT /api/teachers/[id]', async () => {
    const { id } = await params;
    if (!uuidPattern.test(id)) return apiError('VALIDATION_ERROR', 'Invalid teacher ID.');
    const input = await readGuruInput(request);
    if (input instanceof Response) return input;
    const { name, email, phone, photo, session_rate, subjects, supervisor_id, status, reset_password, new_password } = input;

    return getDatabase().transaction(async (tx) => {
      const [teacher] = await tx.execute<Teacher>(sql`
        select id, user_id, email, name, phone, status from public.teachers where id = ${id} for update
      `);
      if (!teacher) return apiError('NOT_FOUND', 'Teacher not found.');

      if (reset_password || new_password) {
        const password = new_password || generateGuruPassword();
        await resetGuruPassword(tx, teacher.email, password);
        return apiSuccess({ new_password: password, email: teacher.email, name: teacher.name });
      }

      const teacherUpdates: SQL[] = [];
      const userUpdates: SQL[] = [];
      if (name) {
        teacherUpdates.push(sql`name = ${name}`);
        userUpdates.push(sql`full_name = ${name}`);
      }
      const targetEmail = email ? await getGuaranteedUniqueEmail(email, name || teacher.name, 'guru', teacher.user_id ?? undefined, teacher.email) : undefined;
      if (targetEmail) {
        teacherUpdates.push(sql`email = ${targetEmail}`);
        userUpdates.push(sql`email = ${targetEmail}`);
      }
      if (phone) {
        teacherUpdates.push(sql`phone = ${phone}`);
        userUpdates.push(sql`phone = ${phone}`);
      }
      if (photo) {
        teacherUpdates.push(sql`photo_url = ${photo}`);
        userUpdates.push(sql`avatar_url = ${photo}`);
      }
      if (status) {
        teacherUpdates.push(sql`status = ${status}`);
        userUpdates.push(sql`status = ${status}`);
      }
      if (session_rate !== undefined) teacherUpdates.push(sql`session_rate = ${session_rate}`);
      if (subjects) teacherUpdates.push(sql`subjects = array(select jsonb_array_elements_text(${JSON.stringify(subjects)}::jsonb))`);
      if (supervisor_id !== undefined) teacherUpdates.push(sql`supervisor_id = ${supervisor_id}`);
      if (!teacherUpdates.length) return apiError('VALIDATION_ERROR', 'No teacher changes were provided.');

      if (userUpdates.length) {
        const [linked] = await tx.execute<{ id: string }>(sql`
          update public.users set ${sql.join(userUpdates, sql`, `)}
          where ${teacher.user_id ? sql`id = ${teacher.user_id}` : sql`email = ${teacher.email} and category = 'Guru'`}
          returning id
        `);
        if (!teacher.user_id) {
          const [profile] = linked ? [linked] : await tx.execute<{ id: string }>(sql`
            insert into public.users (email, full_name, phone, avatar_url, category, role_id, status)
            values (${targetEmail ?? teacher.email}, ${name || teacher.name}, ${phone || teacher.phone},
              ${photo ?? ''}, 'Guru', '22222222-2222-2222-2222-000000000002', ${status ?? teacher.status})
            returning id
          `);
          teacherUpdates.push(sql`user_id = ${profile.id}`);
        }
      }

      const [updated] = await tx.execute(sql`
        update public.teachers set ${sql.join(teacherUpdates, sql`, `)} where id = ${id} returning *
      `);
      if (targetEmail && targetEmail !== teacher.email.toLowerCase()) {
        const [result] = await tx.execute<{ synced: boolean }>(sql`
          select public.sync_user_email(${teacher.email}, ${targetEmail}, ${name || teacher.name}) as synced
        `);
        if (!result?.synced) throw new Error('Failed to synchronize the Supabase email address.');
      }
      return apiSuccess({ ...updated, status: toApiStatus(updated.status) });
    });
  }, 'teachers:update');
}

export async function DELETE(_request: Request, { params }: Context) {
  return runGuruRequest('DELETE /api/teachers/[id]', async () => {
    const { id } = await params;
    if (!uuidPattern.test(id)) return apiError('VALIDATION_ERROR', 'Invalid teacher ID.');
    const [deleted] = await deleteGuru([id]);
    return deleted ? apiSuccess(deleted) : apiError('NOT_FOUND', 'Teacher not found.');
  }, 'teachers:delete');
}
