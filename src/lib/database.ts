import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';

const databaseGlobal = globalThis as typeof globalThis & {
  sahabatTumbuhDatabase?: { url: string; db: ReturnType<typeof drizzle> };
};

export function getDatabase() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error('DATABASE_URL belum dikonfigurasi.');

  const cached = databaseGlobal.sahabatTumbuhDatabase;
  if (cached?.url === url) return cached.db;

  const db = drizzle(postgres(url, {
    max: 5,
    prepare: false,
  }));
  databaseGlobal.sahabatTumbuhDatabase = { url, db };
  if (cached) {
    void cached.db.$client.end({ timeout: 5 }).catch(() => {
      console.warn('Gagal menutup koneksi PostgreSQL lama.');
    });
  }
  return db;
}
