import { loadEnv } from '../../src/config/env.js';
import { createDb, createPool, type Db } from '../../src/db/client.js';
import type pg from 'pg';

export type TestDb = { pool: pg.Pool; db: Db; close: () => Promise<void> };

/** Pool + drizzle no Postgres real dos gates (DATABASE_URL do container). */
export function openTestDb(max = 20): TestDb {
  const env = loadEnv();
  const pool = createPool(env, max);
  return { pool, db: createDb(pool), close: () => pool.end() };
}

/** Apaga todos os dados (o schema fica). */
export async function truncateAll(pool: pg.Pool): Promise<void> {
  await pool.query(
    'truncate table gateway_requests, tickets, events, sessions, partner_keys, users restart identity cascade',
  );
}

let seq = 0;
/** Usuário organizador inserido direto por SQL (testes que não dependem da seed). */
export async function insertOrganizer(pool: pg.Pool, email = `org${Date.now()}${seq++}@test.test`): Promise<string> {
  const id = `usr_t${String(Date.now()).slice(-6)}${String(seq++).padStart(5, '0')}`.slice(0, 16);
  await pool.query(
    `insert into users (id, name, email, password_hash, role) values ($1, 'Org teste', $2, 'x', 'organizer')`,
    [id, email],
  );
  return id;
}

/** Evento inserido direto por SQL. */
export async function insertEvent(
  pool: pg.Pool,
  organizerId: string,
  opts: { capacity?: number; priceCents?: number; status?: 'draft' | 'published' | 'cancelled' } = {},
): Promise<string> {
  const id = `evt_t${String(Date.now()).slice(-6)}${String(seq++).padStart(5, '0')}`.slice(0, 16);
  await pool.query(
    `insert into events (id, organizer_id, name, starts_at, venue, capacity, price_cents, status, published_at)
     values ($1, $2, 'Evento teste', now() + interval '7 days', 'Local', $3, $4, $5,
             case when $5 = 'draft' then null else now() end)`,
    [id, organizerId, opts.capacity ?? 5, opts.priceCents ?? 1000, opts.status ?? 'published'],
  );
  return id;
}
