import { apiError, apiSuccess, handleApiError } from '@/lib/api-response';
import { recoverAutomaticReportDeliveries, recoverReportDeliveryStatuses } from '@/lib/report-delivery';
import { processReportDrafts } from '@/lib/learning-report-drafts';

export const maxDuration = 60;

export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get('authorization') !== `Bearer ${secret}`) {
    return apiError('UNAUTHENTICATED', 'Invalid draft worker credentials.');
  }
  try {
    await recoverReportDeliveryStatuses();
    await Promise.all([processReportDrafts(), recoverAutomaticReportDeliveries()]);
    return apiSuccess(null);
  } catch (error) {
    return handleApiError(error, { context: 'Learning report drafts cron', database: true });
  }
}
