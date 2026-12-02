import { randomBytes } from 'node:crypto';
import { sql } from 'drizzle-orm';
import { apiError, apiPaginated, apiSuccess, readPagination } from '@/lib/api-response';
import { getDatabase } from '@/lib/database';
import { getGuaranteedUniqueEmail } from '@/utils/emailUtils';
import {
  archiveStudents, parentScope, readStudentInput, runStudentRequest, studentFields, uuidPattern, waliRoleId,
} from './shared';

type StatusCounts = { all: number; active: number; inactive: number; archived: number };

export async function GET(request: Request) {
  return runStudentRequest('GET /api/students', 'students:read', async ({ waliUserId }) => {
    const params = new URL(request.url).searchParams;
    const paginated = params.has('page') || params.has('pageSize') || params.has('limit');
    if (params.has('limit') && !params.has('pageSize')) params.set('pageSize', params.get('limit') ?? '');
    const pagination = readPagination(params);
    if (!pagination) return apiError('VALIDATION_ERROR', 'page must be a positive integer and pageSize must be between 1 and 100.');
    const { page, pageSize, offset } = pagination;
    const status = params.get('status') ?? 'all';
    if (status !== 'all' && status !== 'active' && status !== 'inactive' && status !== 'archived') {
      return apiError('VALIDATION_ERROR', 'Invalid student status.');
    }

    const sortBy = params.get('sort_by');
    const column = sortBy === 'name' || sortBy === 'grade' ? sql`s.${sql.identifier(sortBy)}` : sql`s.created_at`;
    const direction = params.get('sort_order') === 'desc' ? sql`desc` : sql`asc`;
    const search = params.get('search')?.trim();
    const searchFilter = search ? sql`and (
      strpos(lower(s.name), lower(${search})) > 0 or strpos(lower(s.nickname), lower(${search})) > 0
      or strpos(lower(s.grade), lower(${search})) > 0 or strpos(lower(p.name), lower(${search})) > 0
    )` : sql.empty();
    const from = sql`
      from public.students s left join public.parents p on p.id = s.parent_id
      where true ${parentScope(waliUserId)} ${searchFilter}
    `;
    const archived = sql`(s.is_deleted or s.deleted_at is not null)`;
    const statusFilter = status === 'archived' ? sql`and ${archived}`
      : sql`and not ${archived} ${status === 'all' ? sql.empty() : sql`and s.status = ${status}`}`;
    const query = sql`
      select ${studentFields} ${from} ${statusFilter}
      order by ${column} ${direction}, s.id
    `;
    const db = getDatabase();
    if (!paginated) return apiSuccess(Array.from(await db.execute(query)));

    const { data, counts } = await db.transaction(async (tx) => {
      const [counts] = await tx.execute<StatusCounts>(sql`
        select count(*) filter (where not ${archived})::int as "all",
          count(*) filter (where not ${archived} and s.status = 'active')::int as active,
          count(*) filter (where not ${archived} and s.status = 'inactive')::int as inactive,
          count(*) filter (where ${archived})::int as archived
        ${from}
      `);
      const rows = await tx.execute(sql`${query} limit ${pageSize} offset ${offset}`);
      return { data: Array.from(rows), counts };
    }, { isolationLevel: 'repeatable read', accessMode: 'read only' });

    return apiPaginated(data, { page, pageSize, total: counts[status] }, { counts });
  });
}

export async function POST(request: Request) {
  return runStudentRequest('POST /api/students', 'students:create', async ({ waliUserId }) => {
    const input = await readStudentInput(request);
    if (input instanceof Response) return input;
    const { name, nickname, grade, parentId, status, notes, avatarUrl, newParentName, newParentPhone } = input;
    if (!name || !grade) return apiError('VALIDATION_ERROR', 'Student name and grade are required.');
    const newParent = Boolean(newParentName || newParentPhone);
    if (newParent ? !newParentName || !newParentPhone : !parentId) {
      return apiError('VALIDATION_ERROR', 'Select a guardian or provide the new guardian’s name and phone number.');
    }
    if (newParent && waliUserId) return apiError('FORBIDDEN', 'You do not have permission to create another guardian account.');
    const parentEmail = newParent ? await getGuaranteedUniqueEmail(null, name, 'wali') : null;

    return getDatabase().transaction(async (tx) => {
      let linkedParentId = parentId;
      let password: string | null = null;
      if (parentEmail) {
        password = `Wli${randomBytes(12).toString('base64url')}!`;
        const [parent] = await tx.execute<{ id: string; email: string; user_id: string | null }>(sql`
          insert into public.parents (name, phone, email, address)
          values (${newParentName}, ${newParentPhone}, ${parentEmail}, 'Alamat Belum Diisi')
          returning id, email, user_id
        `);
        linkedParentId = parent.id;
        let userId = parent.user_id;
        if (!userId) {
          const [user] = await tx.execute<{ id: string }>(sql`
            insert into public.users (email, full_name, phone, category, role_id)
            values (${parent.email}, ${newParentName}, ${newParentPhone}, 'Wali', ${waliRoleId}) returning id
          `);
          userId = user.id;
          await tx.execute(sql`update public.parents set user_id = ${userId} where id = ${parent.id}`);
        }
        const [created] = await tx.execute<{ updated: boolean }>(sql`
          select public.reset_user_password(${parent.email}, ${password}) as updated
        `);
        if (!created?.updated) throw new Error('Failed to create the guardian account.');
        await tx.execute(sql`update public.users set full_name = ${newParentName}, phone = ${newParentPhone} where id = ${userId}`);
      } else {
        const [parent] = await tx.execute(sql`
          select p.id from public.parents p where p.id = ${linkedParentId} ${parentScope(waliUserId)} for key share
        `);
        if (!parent) return apiError('NOT_FOUND', 'Guardian not found.');
      }

      const [student] = await tx.execute(sql`
        with created as (
          insert into public.students (name, nickname, grade, parent_id, status, notes, avatar_url)
          values (${name}, ${nickname || name.split(' ')[0]}, ${grade}, ${linkedParentId},
            ${status ?? 'active'}, ${notes || 'Belajar dengan semangat'}, ${avatarUrl ?? ''})
          returning *
        )
        select ${studentFields} from created s left join public.parents p on p.id = s.parent_id
      `);
      return apiSuccess({ ...student, generated_password: password, parent_account_email: password ? student.parent_email : null }, { status: 201 });
    });
  });
}

export async function DELETE(request: Request) {
  return runStudentRequest('DELETE /api/students', 'students:delete', async ({ waliUserId }) => {
    const body: { ids?: unknown } | null = await request.json().catch(() => null);
    const ids = body?.ids;
    if (!Array.isArray(ids) || !ids.length || ids.some((id) => typeof id !== 'string' || !uuidPattern.test(id))) {
      return apiError('VALIDATION_ERROR', 'Invalid list of student IDs.');
    }
    const archived = await archiveStudents(ids, waliUserId);
    return apiSuccess({ ids: archived.map(({ id }) => id) });
  });
}
