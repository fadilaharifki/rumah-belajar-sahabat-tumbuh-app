import { sql } from 'drizzle-orm';
import { apiError, apiSuccess, handleApiError } from '@/lib/api-response';
import { getDatabase } from '@/lib/database';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const cronSecret = process.env.CRON_SECRET;
  if (cronSecret && request.headers.get('authorization') !== `Bearer ${cronSecret}`) {
    return apiError('UNAUTHENTICATED', 'Invalid or missing cron authorization.');
  }

  if (!process.env.DATABASE_URL) {
    return apiError('DATABASE_UNAVAILABLE', 'The database connection is not configured.');
  }

  const start = performance.now();
  try {
    await getDatabase().execute(sql`select 1 from public.roles limit 1`);

    return apiSuccess({
      latencyMs: Math.round(performance.now() - start),
      timestamp: new Date().toISOString(),
    });
  } catch (error) {
    return handleApiError(error, {
      context: 'GET /api/cron/keep-alive',
      message: 'The database keep-alive check failed.',
      database: true,
      databaseMessage: 'The database is temporarily unavailable.',
    });
  }
}
