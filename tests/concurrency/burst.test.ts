// R07 pela rota real: app em porta efêmera, 30 compras simultâneas por HTTP num evento novo com lotação 5.
// 20 rodadas, uma por teste (requisito da spec: a linha do arquivo mostra "(20 tests)").
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { loadEnv } from '../../src/config/env.js';
import { runSeed, SEED_PARTNER_KEY } from '../../src/db/seed.js';
import { buildApp } from '../../src/http/app.js';
import { checkInvariants } from '../../src/sales/invariants.js';
import { insertEvent, insertOrganizer, openTestDb, truncateAll } from '../helpers/db.js';

const ROUNDS = 20;
const BURST = 30;
const CAPACITY = 5;

const env = loadEnv();
const t = openTestDb(20);
let app: FastifyInstance;
let base = '';
let org = '';
beforeAll(async () => {
  await truncateAll(t.pool);
  await runSeed(t.db, env);
  org = await insertOrganizer(t.pool);
  app = await buildApp({ db: t.db, env });
  await app.listen({ port: 0, host: '127.0.0.1' });
  const addr = app.server.address();
  if (!addr || typeof addr === 'string') throw new Error('endereço inesperado');
  base = `http://127.0.0.1:${addr.port}`;
});
afterAll(async () => {
  expect(await checkInvariants(t.db)).toEqual([]);
  await app.close();
  await t.close();
});

describe('rajada HTTP: 30 compras simultâneas, lotação 5', () => {
  test.each(Array.from({ length: ROUNDS }, (_, i) => i + 1))('rodada %i: exatamente 5×202 e 25×409', async (round) => {
    const evt = await insertEvent(t.pool, org, { capacity: CAPACITY });
    const responses = await Promise.all(
      Array.from({ length: BURST }, async (_, i) => {
        const r = await fetch(`${base}/api/partner/events/${evt}/purchases`, {
          method: 'POST',
          headers: { 'X-Api-Key': SEED_PARTNER_KEY.key, 'Content-Type': 'application/json' },
          body: JSON.stringify({ buyerEmail: `carga${round}-${i}@example.com`, cardNumber: '4000000000000001' }),
        });
        return { status: r.status, body: await r.text() };
      }),
    );
    const ok = responses.filter((r) => r.status === 202);
    const sold = responses.filter((r) => r.status === 409);
    expect(ok).toHaveLength(CAPACITY);
    expect(sold).toHaveLength(BURST - CAPACITY);
    for (const r of sold) expect(r.body).toBe('{"error":"sold_out"}');

    const db = await t.pool.query(
      `select e.occupied,
              (select count(*)::int from tickets where event_id = e.id and status = 'pending') as pending,
              (select count(distinct code)::int from tickets where event_id = e.id) as codes,
              (select count(*)::int from tickets where event_id = e.id) as total
         from events e where e.id = $1`,
      [evt],
    );
    expect(db.rows[0]).toEqual({ occupied: CAPACITY, pending: CAPACITY, codes: CAPACITY, total: CAPACITY });
    const codes = new Set(ok.map((r) => (JSON.parse(r.body) as { code: string }).code));
    expect(codes.size).toBe(CAPACITY);
  });
});
