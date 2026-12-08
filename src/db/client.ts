import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import { sql } from 'drizzle-orm';
import pg from 'pg';
import type { Env } from '../config/env.js';
import * as schema from './schema.js';

export type Db = NodePgDatabase<typeof schema>;

export function createPool(env: Pick<Env, 'DATABASE_URL'>, max = 20): pg.Pool {
  return new pg.Pool({ connectionString: env.DATABASE_URL, max, connectionTimeoutMillis: 5000 });
}

export function createDb(pool: pg.Pool): Db {
  return drizzle(pool, { schema });
}

/** SELECT 1; usado pelo /health. */
export async function pingDb(db: Db): Promise<void> {
  await db.execute(sql`select 1`);
}
