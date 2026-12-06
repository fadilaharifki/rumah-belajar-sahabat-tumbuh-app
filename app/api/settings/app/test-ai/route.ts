import { apiError, apiSuccess } from '@/lib/api-response';
import { validateAppSetting } from '@/lib/app-settings';
import { testReportGeneration } from '@/lib/learning-report-drafts';
import { normalizeReportProvider } from '@/lib/report-ai-provider';
import { runSettingsRequest } from '../shared';

export async function POST(request: Request) {
  const site = request.headers.get('sec-fetch-site');
  if ((site && site !== 'same-origin') || request.headers.get('content-type')?.split(';')[0] !== 'application/json') {
    return apiError('VALIDATION_ERROR', 'Send a same-origin JSON request.');
  }

  const body = await request.json().catch(() => null);
  return runSettingsRequest(async () => {
    const provider = typeof body?.provider === 'string' ? normalizeReportProvider(body.provider) : null;
    const model = typeof body?.model === 'string' ? body.model.trim() : '';

    try {
      validateAppSetting('ai.report_generation', { enabled: true, provider, model });
    } catch {
      return apiError('VALIDATION_ERROR', 'Enter a valid provider and model.');
    }
    if (!provider) return apiError('VALIDATION_ERROR', 'Enter a valid provider.');

    const apiKey = typeof body?.apiKey === 'string' ? body.apiKey.trim() : '';
    if (body?.apiKey !== undefined && (apiKey.length > 1024 || !/^[!-~]+$/.test(apiKey))) {
      return apiError('VALIDATION_ERROR', 'Enter a valid API key.');
    }

    const error = await testReportGeneration(provider, model, apiKey || undefined);
    return error ? apiError('VALIDATION_ERROR', error) : apiSuccess({ connected: true });
  }, ['settings:manage', 'settings:manage_ai_credentials']);
}
