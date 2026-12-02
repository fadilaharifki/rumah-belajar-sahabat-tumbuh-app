import { sql } from 'drizzle-orm';
import { apiSuccess, handleApiError } from '@/lib/api-response';
import { getDatabase } from '@/lib/database';
import { supabase } from '@/lib/supabaseClient';

export async function GET() {
  try {
    if (process.env.DATABASE_URL) {
      const data = await getDatabase().execute<{ id: string; name: string }>(sql`
        select id, name
        from public.roles
        order by created_at, id
      `);
      return apiSuccess(Array.from(data));
    }

    const { data, error } = await supabase
      .from('roles')
      .select('id, name')
      .order('created_at')
      .order('id');

    if (error) throw error;
    return apiSuccess(data);
  } catch (error) {
    return handleApiError(error, {
      context: 'GET /api/dropdown/roles',
      message: 'Failed to load role options.',
      database: true,
      databaseMessage: 'The database is temporarily unavailable. Try again shortly.',
    });
  }
}
