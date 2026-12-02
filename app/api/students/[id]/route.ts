import { sql, type SQL } from 'drizzle-orm';
import { apiError, apiSuccess } from '@/lib/api-response';
import { getDatabase } from '@/lib/database';
import { archiveStudents, parentScope, readStudentInput, runStudentRequest, studentFields, uuidPattern } from '../shared';

type Context = { params: Promise<{ id: string }> };

export async function PUT(request: Request, { params }: Context) {
  return runStudentRequest('PUT /api/students/[id]', 'students:update', async ({ waliUserId }) => {
    const { id } = await params;
    if (!uuidPattern.test(id)) return apiError('VALIDATION_ERROR', 'Invalid student ID.');
    const input = await readStudentInput(request);
    if (input instanceof Response) return input;
    const { name, nickname, grade, parentId, status, notes, avatarUrl, restore, isDeleted } = input;
    // Archiving is handled by the DELETE endpoints so it always checks students:delete.
    if (isDeleted === true && !restore) return apiError('VALIDATION_ERROR', 'Use the DELETE endpoint to archive a student.');
    const restoring = restore || isDeleted === false;
    const updates: SQL[] = [];
    if (name) updates.push(sql`name = ${name}`);
    if (nickname) updates.push(sql`nickname = ${nickname}`);
    if (grade) updates.push(sql`grade = ${grade}`);
    if (parentId) updates.push(sql`parent_id = ${parentId}`);
    if (notes !== undefined) updates.push(sql`notes = ${notes}`);
    if (avatarUrl !== undefined) updates.push(sql`avatar_url = ${avatarUrl}`);
    if (restoring) updates.push(sql`is_deleted = false`, sql`deleted_at = null`, sql`status = 'active'`);
    else if (status) updates.push(sql`status = ${status}`);
    if (!updates.length) return apiError('VALIDATION_ERROR', 'No student changes were provided.');

    const [updated] = await getDatabase().execute(sql`
      with updated as (
        update public.students target set ${sql.join(updates, sql`, `)}
        where target.id = ${id}
          ${waliUserId ? sql`and exists (
            select 1 from public.parents p where p.id = target.parent_id ${parentScope(waliUserId)}
          )` : sql.empty()}
          ${parentId ? sql`and exists (select 1 from public.parents p where p.id = ${parentId} ${parentScope(waliUserId)})` : sql.empty()}
        returning *
      )
      select ${studentFields} from updated s left join public.parents p on p.id = s.parent_id
    `);
    return updated ? apiSuccess(updated) : apiError('NOT_FOUND', 'Student or guardian not found.');
  });
}

export async function DELETE(_request: Request, { params }: Context) {
  return runStudentRequest('DELETE /api/students/[id]', 'students:delete', async ({ waliUserId }) => {
    const { id } = await params;
    if (!uuidPattern.test(id)) return apiError('VALIDATION_ERROR', 'Invalid student ID.');
    const [archived] = await archiveStudents([id], waliUserId);
    return archived ? apiSuccess(archived) : apiError('NOT_FOUND', 'Student not found.');
  });
}
