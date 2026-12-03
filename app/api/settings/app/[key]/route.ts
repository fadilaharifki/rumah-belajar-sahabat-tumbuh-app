import { sql } from 'drizzle-orm';
import { apiError, apiSuccess } from '@/lib/api-response';
import { isAppSettingKey, validateAppSetting } from '@/lib/app-settings';
import { getDatabase } from '@/lib/database';
import { clearSessionCookies } from '@/lib/serverAuth';
import { getReportProviders, saveReportApiKey } from '@/lib/report-ai-credentials';
import { normalizeReportProvider } from '@/lib/report-ai-provider';
import { runSettingsRequest } from '../shared';

function compareVersions(next: string, current: string) {
  const parts = next.split('.').map(BigInt);
  const currentParts = current.split('.').map(BigInt);
  const difference = parts.findIndex((part, index) => part !== currentParts[index]);
  if (difference === -1) return 0;
  return parts[difference] > currentParts[difference] ? 1 : -1;
}

export async function PATCH(request: Request, { params }: { params: Promise<{ key: string }> }) {
  const site = request.headers.get('sec-fetch-site');
  if ((site && site !== 'same-origin') || request.headers.get('content-type')?.split(';')[0] !== 'application/json') {
    return apiError('VALIDATION_ERROR', 'Send a same-origin JSON request.', { 'Cache-Control': 'private, no-store' });
  }

  const { key } = await params;
  const body = await request.json().catch(() => null);
  const permission = key === 'ai.report_generation' && body?.apiKey !== undefined
    ? ['settings:manage', 'settings:manage_ai_credentials']
    : 'settings:manage';

  return runSettingsRequest(async (profileId) => {
    if (!isAppSettingKey(key)) return apiError('NOT_FOUND', 'Application setting not found.');
    let value: unknown = body?.value;

    try {
      validateAppSetting(key, value);
    } catch {
      return apiError('VALIDATION_ERROR', 'The setting value is invalid.');
    }

    let apiKey = '';
    let providerId: string | null = null;
    if (key === 'ai.report_generation') {
      const setting = validateAppSetting(key, value);
      providerId = setting.provider ? normalizeReportProvider(setting.provider) : null;
      if (setting.provider && !providerId) {
        return apiError('VALIDATION_ERROR', 'Enter a provider name or an HTTPS base URL without credentials or query parameters.');
      }
      if (body?.apiKey !== undefined) {
        apiKey = typeof body.apiKey === 'string' ? body.apiKey.trim() : '';
        if (!providerId || !apiKey || apiKey.length > 1024 || !/^[!-~]+$/.test(apiKey)) {
          return apiError('VALIDATION_ERROR', 'Enter a provider and a valid API key.');
        }
      }
      if (setting.enabled && !apiKey && !(await getReportProviders()).some(({ id, configured }) => id === providerId && configured)) {
        return apiError('VALIDATION_ERROR', 'Configure the selected AI provider before enabling report generation.');
      }
      value = { ...setting, provider: providerId, model: setting.model?.trim() ?? null };
    }

    const result = await getDatabase().transaction(async (tx) => {
      if (key === 'auth.session_version') {
        const [current] = await tx.execute<{ value: unknown }>(sql`
          select value from public.app_settings where key = ${key} for update
        `);
        if (!current) return apiError('NOT_FOUND', 'Application setting not found.');
        const currentVersion = validateAppSetting(key, current.value);
        const order = compareVersions(validateAppSetting(key, value), currentVersion);
        if (order === 0) return apiSuccess({ value, sessionInvalidated: false });
        if (order < 0) return apiError('CONFLICT', 'Enter a version higher than the current session version.');
        if (body.confirmSessionReset !== true) {
          return apiError('VALIDATION_ERROR', 'Confirm that all users will need to sign in again.');
        }
      }

      const [updated] = await tx.execute<{ value: unknown }>(sql`
        update public.app_settings
        set value = ${JSON.stringify(value)}::jsonb, updated_by = ${profileId}
        where key = ${key}
        returning value
      `);
      if (!updated) return apiError('NOT_FOUND', 'Application setting not found.');
      if (apiKey && providerId) await saveReportApiKey(tx, providerId, apiKey);
      if (key === 'auth.session_version') return null;
      return apiSuccess({ value: updated.value, sessionInvalidated: false });
    });

    if (result) return result;
    await clearSessionCookies();
    return apiSuccess({ value, sessionInvalidated: true });
  }, permission);
}
