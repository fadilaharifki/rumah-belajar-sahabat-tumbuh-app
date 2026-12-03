import 'server-only';

import { sql } from 'drizzle-orm';
import { getDatabase } from '@/lib/database';

type ReportGenerationSetting =
  | { enabled: false; provider: string | null; model: string | null }
  | { enabled: true; provider: string; model: string };

export type AppSettings = {
  'ai.report_generation': ReportGenerationSetting;
  'reports.parent_link': { expiry_days: number };
  'reports.delivery': { mode: 'manual' | 'automatic' };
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
  'reports.delivery': (value): value is AppSettings['reports.delivery'] =>
    isObject(value) && Object.keys(value).length === 1 &&
    (value.mode === 'manual' || value.mode === 'automatic'),
  'auth.session_version': (value): value is string =>
    typeof value === 'string' && /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.test(value),
};

export function isAppSettingKey(key: string): key is AppSettingKey {
  return Object.hasOwn(validators, key);
}

export function validateAppSetting<Key extends AppSettingKey>(key: Key, value: unknown): AppSettings[Key] {
  if (!isAppSettingKey(key)) throw new Error('Unknown application setting.');
  if (!validators[key](value)) throw new Error(`Invalid application setting: ${key}.`);
  return value;
}

function readAppSetting<Key extends AppSettingKey>(key: Key, row: { value: unknown } | undefined): AppSettings[Key] {
  if (!row) throw new Error(`Application setting is missing: ${key}.`);

  if (key === 'ai.report_generation' && isObject(row.value) && Object.hasOwn(row.value, 'api_key')) {
    // Legacy settings used this JSON field. Credentials now belong in Vault.
    const value = { ...row.value };
    delete value.api_key;
    return validateAppSetting(key, value);
  }

  return validateAppSetting(key, row.value);
}

export async function getAppSetting<Key extends AppSettingKey>(key: Key): Promise<AppSettings[Key]> {
  const [row] = await getDatabase().execute<{ value: unknown }>(sql`
    select value from public.app_settings where key = ${key}
  `);
  return readAppSetting(key, row);
}

export async function getAppSettings(): Promise<AppSettings> {
  const keys = Object.keys(validators) as AppSettingKey[];
  const rows = await getDatabase().execute<{ key: AppSettingKey; value: unknown }>(sql`
    select key, value from public.app_settings
    where key in (${sql.join(keys.map((key) => sql`${key}`), sql`, `)})
  `);
  const byKey = new Map(rows.map((row) => [row.key, row]));
  return {
    'auth.session_version': readAppSetting('auth.session_version', byKey.get('auth.session_version')),
    'ai.report_generation': readAppSetting('ai.report_generation', byKey.get('ai.report_generation')),
    'reports.parent_link': readAppSetting('reports.parent_link', byKey.get('reports.parent_link')),
    'reports.delivery': readAppSetting('reports.delivery', byKey.get('reports.delivery')),
  };
}
