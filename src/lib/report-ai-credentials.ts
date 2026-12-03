import 'server-only';

import { sql } from 'drizzle-orm';
import { getDatabase } from '@/lib/database';

const secretPrefix = 'reports.ai.';

export async function getReportProviders() {
  const secrets = await getDatabase().execute<{ name: string }>(sql`
    select name from vault.secrets where name like ${secretPrefix + '%'}
  `);
  const providers = secrets.map(({ name }) => ({
    id: name.slice(secretPrefix.length),
    configured: true,
    storedInVault: true,
  }));
  if (!providers.some(({ id }) => id === 'openai') && process.env.OPENAI_API_KEY?.trim()) {
    providers.push({ id: 'openai', configured: true, storedInVault: false });
  }
  return providers;
}

type Transaction = Parameters<Parameters<ReturnType<typeof getDatabase>['transaction']>[0]>[0];

export async function saveReportApiKey(tx: Transaction, provider: string, apiKey: string) {
  const secretName = secretPrefix + provider;
  await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${secretName}, 0))`);
  const [existing] = await tx.execute<{ id: string }>(sql`
    select id from vault.secrets where name = ${secretName}
  `);
  if (existing) {
    await tx.execute(sql`select vault.update_secret(${existing.id}::uuid, ${apiKey}::text)`);
  } else {
    await tx.execute(sql`select vault.create_secret(${apiKey}::text, ${secretName}::text)`);
  }
}
