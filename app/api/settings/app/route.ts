import { apiSuccess } from '@/lib/api-response';
import { getAppSettings } from '@/lib/app-settings';
import { getReportProviders } from '@/lib/report-ai-credentials';
import { runSettingsRequest } from './shared';

export async function GET() {
  return runSettingsRequest(async () => {
    const [settings, reportProviders] = await Promise.all([getAppSettings(), getReportProviders()]);
    return apiSuccess({ settings, reportProviders });
  });
}
