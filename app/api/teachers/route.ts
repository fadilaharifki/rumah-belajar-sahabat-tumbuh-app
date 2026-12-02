import { toApiStatus } from '@/lib/account-api-values';
import { sql } from 'drizzle-orm';
import { apiError, apiPaginated, apiSuccess, readPagination } from '@/lib/api-response';
import { getDatabase } from '@/lib/database';
import { getGuaranteedUniqueEmail } from '@/utils/emailUtils';
import { defaultSubjects, deleteGuru, generateGuruPassword, readGuruInput, resetGuruPassword, runGuruRequest, uuidPattern } from './shared';

export async function GET(request: Request) {
  return runGuruRequest('GET /api/teachers', async () => {
    const params = new URL(request.url).searchParams;
    const sortBy = params.get('sort_by');
    const sortColumn = sortBy && ['email', 'phone', 'session_rate', 'created_at'].includes(sortBy)
      ? sql`t.${sql.identifier(sortBy)}`
      : sql`t.name`;
    const direction = params.get('sort_order') === 'desc' ? sql`desc` : sql`asc`;

    const paginated = params.has('page') || params.has('pageSize');
    const pagination = readPagination(params);
    if (!pagination) {
      return apiError('VALIDATION_ERROR', 'page must be a positive integer and pageSize must be between 1 and 100.');
    }
    const { page, pageSize, offset } = pagination;
    const search = params.get('search')?.trim();
    const where = search ? sql`where
      strpos(lower(t.name), lower(${search})) > 0
      or strpos(lower(t.email), lower(${search})) > 0
      or strpos(lower(t.phone), lower(${search})) > 0
      or strpos(lower(array_to_string(coalesce(t.subjects, array['Umum', 'Pendampingan']::text[]), ', ')), lower(${search})) > 0
    ` : sql.empty();
    const query = sql`
      select t.id, t.user_id, t.name, t.email, t.phone, t.supervisor_id, supervisor.full_name as supervisor_name,
        coalesce(t.session_rate, 20000)::float8 as session_rate,
        coalesce(nullif(t.photo_url, ''), u.avatar_url, '') as photo_url,
        coalesce(nullif(t.photo_url, ''), u.avatar_url, '') as avatar_url,
        coalesce(t.subjects, array['Umum', 'Pendampingan']::text[]) as subjects,
        u.role_id,
        case when coalesce(u.status::text, t.status::text) = 'Nonaktif' then 'inactive' else 'active' end as status
      from public.teachers t
      left join public.users u on u.id = t.user_id
      left join public.users supervisor on supervisor.id = t.supervisor_id
      ${where}
      order by ${sortColumn} ${direction}, t.id
    `;
    const db = getDatabase();
    if (!paginated) return apiSuccess(Array.from(await db.execute(query)));

    const { rows, total } = await db.transaction(async (tx) => {
      const [count] = await tx.execute<{ total: number }>(sql`
        select count(*)::int as total from public.teachers t ${where}
      `);
      const rows = await tx.execute(sql`${query} limit ${pageSize} offset ${offset}`);
      return { rows: Array.from(rows), total: count.total };
    }, { isolationLevel: 'repeatable read', accessMode: 'read only' });

    return apiPaginated(rows, { page, pageSize, total });
  }, 'teachers:list');
}

export async function POST(request: Request) {
  return runGuruRequest('POST /api/teachers', async () => {
    const input = await readGuruInput(request);
    if (input instanceof Response) return input;
    const { name, email, phone, photo, session_rate, subjects, supervisor_id } = input;
    if (!name?.trim() || !email?.trim() || !phone?.trim()) {
      return apiError('VALIDATION_ERROR', 'Teacher name, email, and phone number are required.');
    }

    const cleanEmail = await getGuaranteedUniqueEmail(email, name, 'guru');
    const password = generateGuruPassword();
    return getDatabase().transaction(async (tx) => {
      const [teacher] = await tx.execute<{ id: string; user_id: string; email: string; status: string }>(sql`
        insert into public.teachers (name, email, phone, session_rate, photo_url, subjects, supervisor_id)
        values (${name}, ${cleanEmail}, ${phone}, ${session_rate ?? 20000}, ${photo ?? ''},
          array(select jsonb_array_elements_text(${JSON.stringify(subjects ?? defaultSubjects)}::jsonb)), ${supervisor_id ?? null})
        returning *
      `);
      await resetGuruPassword(tx, teacher.email, password);
      await tx.execute(sql`
        update public.users set full_name = ${name}, phone = ${phone}, avatar_url = ${photo ?? ''}
        where id = ${teacher.user_id}
      `);
      return apiSuccess({ ...teacher, status: toApiStatus(teacher.status), generated_password: password }, { status: 201 });
    });
  }, 'teachers:create');
}

export async function DELETE(request: Request) {
  return runGuruRequest('DELETE /api/teachers', async () => {
    const body: { ids?: unknown } | null = await request.json().catch(() => null);
    const ids = body?.ids;
    if (!Array.isArray(ids) || !ids.length || ids.some((id) => typeof id !== 'string' || !uuidPattern.test(id))) {
      return apiError('VALIDATION_ERROR', 'Invalid list of teacher IDs.');
    }
    const deleted = await deleteGuru(ids);
    return apiSuccess({ ids: deleted.map(({ id }) => id) });
  }, 'teachers:delete');
}
