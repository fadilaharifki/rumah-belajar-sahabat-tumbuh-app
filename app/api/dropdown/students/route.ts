import { sql } from 'drizzle-orm';
import { apiSuccess } from '@/lib/api-response';
import { getDatabase } from '@/lib/database';
import { parentScope, runStudentRequest } from '../../students/shared';

export async function GET() {
  return runStudentRequest('GET /api/dropdown/students', null, async ({ waliUserId }) => {
    const rows = await getDatabase().execute<{ id: string; name: string; grade: string }>(sql`
      select s.id, s.name, s.grade
      from public.students s
      left join public.parents p on p.id = s.parent_id
      where s.status = 'active' and not s.is_deleted and s.deleted_at is null
        ${parentScope(waliUserId)}
      order by s.name, s.id
    `);
    return apiSuccess(Array.from(rows));
  });
}
