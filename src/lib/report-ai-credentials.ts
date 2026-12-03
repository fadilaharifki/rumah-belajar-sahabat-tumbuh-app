import 'server-only';

import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import { sql } from 'drizzle-orm';
import { getDatabase } from '@/lib/database';
import { normalizeReportProvider } from '@/lib/report-ai-provider';

const secretPrefix = 'reports.ai.';
const envelope = /^v1\.([a-f0-9]{24})\.([a-f0-9]{32})\.([a-f0-9]{2,2048})$/;
type ProviderStatus = { id: string; configured: boolean; source: 'database' | 'vault' | 'environment' };

function encryptionKey() {
  const key = process.env.AI_SETTINGS_ENCRYPTION_KEY?.trim();
  return key && /^[a-f0-9]{64}$/i.test(key) ? Buffer.from(key, 'hex') : null;
}

export function encryptReportApiKey(provider: string, apiKey: string): string | null {
  const key = encryptionKey();
  if (!key) return null;
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  cipher.setAAD(Buffer.from(provider));
  const encrypted = Buffer.concat([cipher.update(apiKey, 'utf8'), cipher.final()]);
  return ['v1', iv.toString('hex'), cipher.getAuthTag().toString('hex'), encrypted.toString('hex')].join('.');
}

export function readStoredReportCredential(value: unknown) {
  if (!value || typeof value !== 'object' || !('provider' in value) || !('api_key' in value) ||
      typeof value.provider !== 'string' || typeof value.api_key !== 'string' || !envelope.test(value.api_key)) return null;
  const provider = normalizeReportProvider(value.provider);
  return provider ? { provider, encryptedKey: value.api_key } : null;
}

function decryptReportApiKey(provider: string, value: string) {
  const key = encryptionKey();
  const parts = envelope.exec(value);
  if (!key || !parts) return null;
  const [, iv, tag, encrypted] = parts;
  try {
    const decipher = createDecipheriv('aes-256-gcm', key, Buffer.from(iv, 'hex'));
    decipher.setAAD(Buffer.from(provider));
    decipher.setAuthTag(Buffer.from(tag, 'hex'));
    return Buffer.concat([decipher.update(Buffer.from(encrypted, 'hex')), decipher.final()]).toString('utf8');
  } catch {
    return null;
  }
}

async function readCredentialSetting() {
  const [row] = await getDatabase().execute<{ value: unknown }>(sql`
    select value from public.app_settings where key = 'ai.report_generation'
  `);
  return readStoredReportCredential(row?.value);
}

async function hasVault() {
  const [row] = await getDatabase().execute<{ available: boolean }>(sql`
    select to_regclass('vault.secrets') is not null as available
  `);
  return Boolean(row?.available);
}

export async function getReportProviders(): Promise<ProviderStatus[]> {
  const [credential, vaultAvailable] = await Promise.all([readCredentialSetting(), hasVault()]);
  const providers: ProviderStatus[] = [];
  if (vaultAvailable) {
    const secrets = await getDatabase().execute<{ name: string }>(sql`
      select name from vault.secrets where name like ${secretPrefix + '%'}
    `);
    providers.push(...secrets.map(({ name }) => ({
      id: name.slice(secretPrefix.length), configured: true, source: 'vault' as const,
    })));
  }
  if (!providers.some(({ id }) => id === 'openai') && process.env.OPENAI_API_KEY?.trim()) {
    providers.push({ id: 'openai', configured: true, source: 'environment' });
  }
  if (!credential) return providers;
  return [
    { id: credential.provider, configured: Boolean(decryptReportApiKey(credential.provider, credential.encryptedKey)), source: 'database' },
    ...providers.filter(({ id }) => id !== credential.provider),
  ];
}

export async function getReportApiKey(provider: string): Promise<string | null> {
  const credential = await readCredentialSetting();
  if (credential?.provider === provider) return decryptReportApiKey(provider, credential.encryptedKey);
  if (await hasVault()) {
    const [stored] = await getDatabase().execute<{ decrypted_secret: string }>(sql`
      select decrypted_secret from vault.decrypted_secrets where name = ${secretPrefix + provider}
    `);
    if (stored?.decrypted_secret) return stored.decrypted_secret;
  }
  return provider === 'openai' ? process.env.OPENAI_API_KEY?.trim() || null : null;
}
