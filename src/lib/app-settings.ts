import 'server-only';

import { sql } from 'drizzle-orm';
import { getDatabase } from '@/lib/database';

type ReportGenerationSetting =
  | { enabled: false; provider: string | null; model: string | null }
  | { enabled: true; provider: string; model: string };

type AppSettings = {
  'ai.report_generation': ReportGenerationSetting;
  'reports.parent_link': { expiry_days: number };
  'auth.session_version': string;
};

export type AppSettingKey = keyof AppSettings;

function isObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function isNonBlankString(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

function isPositiveInteger(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value > 0;
}

const validators: { [Key in AppSettingKey]: (value: unknown) => value is AppSettings[Key] } = {
  'ai.report_generation': (value): value is ReportGenerationSetting => {
    if (!isObject(value) || Object.keys(value).length !== 3) return false;

    const { enabled, provider, model } = value;
    if (enabled === true) return isNonBlankString(provider) && isNonBlankString(model);
    return enabled === false &&
      (provider === null || isNonBlankString(provider)) &&
      (model === null || isNonBlankString(model));
  },
  'reports.parent_link': (value): value is AppSettings['reports.parent_link'] =>
    isObject(value) && Object.keys(value).length === 1 &&
    isPositiveInteger(value.expiry_days),
  'auth.session_version': (value): value is string =>
    typeof value === 'string' && /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.test(value),
};

export function validateAppSetting<Key extends AppSettingKey>(key: Key, value: unknown): AppSettings[Key] {
  if (!Object.hasOwn(validators, key)) throw new Error('Unknown application setting.');
  if (!validators[key](value)) throw new Error(`Invalid application setting: ${key}.`);
  return value;
}

export async function getAppSetting<Key extends AppSettingKey>(key: Key): Promise<AppSettings[Key]> {
  const [row] = await getDatabase().execute<{ value: unknown }>(sql`
    select value from public.app_settings where key = ${key}
  `);
  if (!row) throw new Error(`Application setting is missing: ${key}.`);
  return validateAppSetting(key, row.value);
}
