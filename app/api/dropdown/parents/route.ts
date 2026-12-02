import { sql } from 'drizzle-orm';
import { apiSuccess } from '@/lib/api-response';
import { getDatabase } from '@/lib/database';
import { runParentRequest } from '../../parents/shared';

export async function GET() {
  return runParentRequest('GET /api/dropdown/parents', null, async ({ parentUserId }) => {
    const rows = await getDatabase().execute<{ id: string; name: string }>(sql`
      select id, name from public.parents
      ${parentUserId ? sql`where user_id = ${parentUserId}` : sql.empty()}
      order by name, id
    `);
    return apiSuccess(Array.from(rows));
  });
}
