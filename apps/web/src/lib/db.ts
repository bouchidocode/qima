import 'server-only';
import { createDb, type Database } from '@qima/db';

const globalForDb = globalThis as unknown as { qimaDb?: Database };

/** One connection pool per server process (kept across dev hot reloads). */
export function getDb(): Database {
  if (!globalForDb.qimaDb) {
    const url = process.env.DATABASE_URL;
    if (!url) throw new Error('DATABASE_URL is not set');
    globalForDb.qimaDb = createDb(url).db;
  }
  return globalForDb.qimaDb;
}
