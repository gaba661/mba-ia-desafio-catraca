// Teste misto (docs/arquitetura.md 4.1 b): compras concorrentes com cartões aprovados e recusados, worker
// ligado, edição de lotação pelo UPDATE condicional de 4.4 e cancelamento no meio. Amostra occupied durante a
// carga; no fim, com todos os pedidos entregues, I1, I2 e I3 valem.
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { cancelEvent } from '../../src/sales/cancel.js';
import { startGatewayWorker } from '../../src/sales/gateway-worker.js';
import { checkInvariants } from '../../src/sales/invariants.js';
import { purchaseTicket } from '../../src/sales/purchase.js';
import { insertEvent, insertOrganizer, openTestDb, truncateAll } from '../helpers/db.js';
import { testGateway, waitFor } from '../helpers/sales.js';

const EVENTS = 5;
const CAPACITY = 5;
const BUYS = 40;
const CARDS = ['4000000000000001', '4000000000000002', '4000000000000003', '4000000000000004', '4000000000009999'];

const t = openTestDb(20);
const gateway = testGateway();
let org = '';
beforeAll(async () => {
  await truncateAll(t.pool);
  org = await insertOrganizer(t.pool);
});
afterAll(() => t.close());

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const rnd = (n: number) => Math.floor(Math.random() * n);

describe('carga mista com worker, edição de lotação e cancelamento', () => {
  test('invariantes valem durante e depois', async () => {
    const worker = startGatewayWorker(t.db, { intervalMs: 20 });
    const ids = await Promise.all(Array.from({ length: EVENTS }, () => insertEvent(t.pool, org, { capacity: CAPACITY })));
    const toCancel = new Set(ids.filter((_, i) => i % 2 === 0));

    let sampling = true;
    let samples = 0;
    let overbooked = 0;
    const sampler = (async () => {
      while (sampling) {
        const r = await t.pool.query('select count(*)::int as n from events where occupied > capacity or occupied < 0');
        overbooked += r.rows[0].n;
        samples++;
        await sleep(5);
      }
    })();

    const results: Record<string, number> = {};
    try {
      await Promise.all(ids.map(async (evt) => {
        const ops: Promise<unknown>[] = [];
        const cancelAt = rnd(BUYS);
        for (let i = 0; i < BUYS; i++) {
          ops.push(
            purchaseTicket({ db: t.db, gateway }, {
              eventId: evt, cardNumber: CARDS[i % CARDS.length]!, buyer: { channel: 'partner', email: `m${i}@example.com` },
            }).then((r) => {
              const k = r.ok ? 'ok' : r.error;
              results[k] = (results[k] ?? 0) + 1;
            }),
          );
          if (i % 8 === 0) {
            const next = 3 + rnd(6);
            ops.push(t.pool.query(
              `update events set capacity = $2, updated_at = now()
                where id = $1 and status in ('draft','published') and occupied <= $2`,
              [evt, next],
            ));
          }
          if (toCancel.has(evt) && i === cancelAt) ops.push(sleep(rnd(30)).then(() => cancelEvent(t.db, evt)));
          if (i % 10 === 0) await sleep(rnd(15));
        }
        await Promise.all(ops);
      }));

      await waitFor(async () => {
        const r = await t.pool.query(`select count(*)::int as n from gateway_requests where status = 'scheduled'`);
        return r.rows[0].n === 0;
      }, 20_000, 20);
    } finally {
      sampling = false;
      await sampler;
      await worker.stop();
    }

    expect(samples).toBeGreaterThan(0);
    expect(overbooked).toBe(0);
    expect(results.ok ?? 0).toBeGreaterThan(0);
    expect(await checkInvariants(t.db)).toEqual([]);

    const r = await t.pool.query(`
      select
        (select count(*)::int from tickets t join events e on e.id = t.event_id
          where e.status = 'cancelled' and t.status in ('pending','confirmed')) as active_in_cancelled,
        (select count(*)::int from events where occupied > capacity) as over,
        (select count(*)::int from tickets t left join gateway_requests g on g.ticket_id = t.id where g.id is null) as no_request,
        (select count(*)::int from gateway_requests where status = 'delivered' and applied is null) as bad_applied,
        (select count(*)::int from tickets where status = 'pending') as pending`);
    expect(r.rows[0]).toEqual({ active_in_cancelled: 0, over: 0, no_request: 0, bad_applied: 0, pending: 0 });
    const cancelled = await t.pool.query(`select count(*)::int as n from events where status = 'cancelled' and occupied = 0`);
    expect(cancelled.rows[0].n).toBe(toCancel.size);
  });
});
