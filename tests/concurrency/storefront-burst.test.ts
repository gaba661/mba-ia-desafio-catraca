// R07 pela vitrine: app em porta efêmera, 30 POST /eventos/:id/comprar simultâneos (sessão de participante) num
// evento novo com lotação 5. 20 rodadas, uma por teste.
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { loadEnv } from '../../src/config/env.js';
import { runSeed } from '../../src/db/seed.js';
import { SOLD_OUT } from '../../src/domain/messages.js';
import { buildApp } from '../../src/http/app.js';
import { createSession, SESSION_COOKIE } from '../../src/http/session.js';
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
let cookie = '';
let participantId = '';
beforeAll(async () => {
  await truncateAll(t.pool);
  await runSeed(t.db, env);
  org = await insertOrganizer(t.pool);
  const r = await t.pool.query(`select id from users where email = 'participante@catraca.test'`);
  participantId = r.rows[0].id;
  cookie = `${SESSION_COOKIE}=${await createSession(t.db, participantId)}`;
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

describe('rajada na vitrine: 30 compras simultâneas, lotação 5', () => {
  test.each(Array.from({ length: ROUNDS }, (_, i) => i + 1))('rodada %i: exatamente 5×303 e 25×409 esgotado', async () => {
    const evt = await insertEvent(t.pool, org, { capacity: CAPACITY });
    const responses = await Promise.all(
      Array.from({ length: BURST }, async () => {
        const r = await fetch(`${base}/eventos/${evt}/comprar`, {
          method: 'POST',
          redirect: 'manual',
          headers: { Cookie: cookie, 'Content-Type': 'application/x-www-form-urlencoded' },
          body: 'cardNumber=4000000000000001',
        });
        return { status: r.status, location: r.headers.get('location'), body: await r.text() };
      }),
    );
    const ok = responses.filter((r) => r.status === 303);
    const sold = responses.filter((r) => r.status === 409);
    expect(ok).toHaveLength(CAPACITY);
    expect(sold).toHaveLength(BURST - CAPACITY);
    for (const r of ok) expect(r.location).toBe('/meus-ingressos');
    for (const r of sold) expect(r.body).toContain(SOLD_OUT);

    const db = await t.pool.query(
      `select e.occupied,
              (select count(*)::int from tickets where event_id = e.id and channel = 'web' and user_id = $2) as web,
              (select count(*)::int from tickets where event_id = e.id) as total
         from events e where e.id = $1`,
      [evt, participantId],
    );
    expect(db.rows[0]).toEqual({ occupied: CAPACITY, web: CAPACITY, total: CAPACITY });
    expect(await checkInvariants(t.db)).toEqual([]);
  });
});
