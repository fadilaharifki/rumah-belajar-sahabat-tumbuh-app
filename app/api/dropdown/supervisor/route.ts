import { toApiCategory } from '@/lib/account-api-values';
import { sql } from 'drizzle-orm';
import { apiSuccess } from '@/lib/api-response';
import { getDatabase } from '@/lib/database';
import { runGuruRequest } from '../../teachers/shared';

export async function GET() {
  return runGuruRequest('GET /api/dropdown/supervisor', async () => {
    const rows = await getDatabase().execute<{ id: string; name: string; category: string }>(sql`
      select id, full_name as name, category
      from public.users
      where category in ('Pemilik', 'Staff', 'Guru')
      order by full_name, id
    `);
    return apiSuccess(rows.map((row) => ({ ...row, category: toApiCategory(row.category) })));
  });
}
