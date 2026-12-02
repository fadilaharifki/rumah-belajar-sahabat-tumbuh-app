import { sql } from 'drizzle-orm';
import { apiSuccess } from '@/lib/api-response';
import { getDatabase } from '@/lib/database';
import { runGuruRequest } from '../../teachers/shared';

export async function GET() {
  return runGuruRequest('GET /api/dropdown/teachers', async () => {
    const rows = await getDatabase().execute(sql`
      select t.id, t.name, t.subjects, case when coalesce(u.status::text, t.status::text) = 'Nonaktif' then 'inactive' else 'active' end as status
      from public.teachers t left join public.users u on u.id = t.user_id
      order by t.name, t.id
    `);
    return apiSuccess(Array.from(rows));
  });
}
