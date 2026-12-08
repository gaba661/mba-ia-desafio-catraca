import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { createSimulatedGateway } from '../../src/sales/gateway.js';
import { processDueGatewayRequests, startGatewayWorker } from '../../src/sales/gateway-worker.js';
import { checkInvariants } from '../../src/sales/invariants.js';
import { purchaseTicket } from '../../src/sales/purchase.js';
import { insertEvent, insertOrganizer, openTestDb, truncateAll } from '../helpers/db.js';
import { CARD, drainGateway, makeAllDue, testGateway, waitFor } from '../helpers/sales.js';

const t = openTestDb();
const gateway = testGateway();
let org = '';
beforeAll(async () => {
  await truncateAll(t.pool);
  org = await insertOrganizer(t.pool);
});
afterAll(async () => {
  expect(await checkInvariants(t.db)).toEqual([]);
  await t.close();
});

async function buy(eventId: string, cardNumber: string, gw = gateway): Promise<string> {
  const r = await purchaseTicket({ db: t.db, gateway: gw }, { eventId, cardNumber, buyer: { channel: 'partner', email: 'g@example.com' } });
  if (!r.ok) throw new Error(r.error);
  return r.ticket.id;
}
const status = async (id: string) => (await t.pool.query('select status from tickets where id = $1', [id])).rows[0]?.status;
const occupied = async (id: string) => (await t.pool.query('select occupied from events where id = $1', [id])).rows[0]?.occupied;
const request = async (ticketId: string) =>
  (await t.pool.query('select status, applied, delivered_at is not null as d from gateway_requests where ticket_id = $1', [ticketId])).rows[0];

describe('processDueGatewayRequests', () => {
  test('0001 confirma; 0002 e outro final recusam e devolvem a vaga; applied = true', async () => {
    const evt = await insertEvent(t.pool, org, { capacity: 5 });
    const ok = await buy(evt, CARD.approvedFast);
    const no = await buy(evt, CARD.declinedFast);
    const other = await buy(evt, CARD.other);
    const slowOk = await buy(evt, CARD.approvedSlow);
    const slowNo = await buy(evt, CARD.declinedSlow);
    expect(await occupied(evt)).toBe(5);
    await drainGateway(t.db, t.pool);
    expect([await status(ok), await status(no), await status(other), await status(slowOk), await status(slowNo)])
      .toEqual(['confirmed', 'declined', 'declined', 'confirmed', 'declined']);
    expect(await occupied(evt)).toBe(2);
    for (const id of [ok, no, other, slowOk, slowNo]) expect(await request(id)).toEqual({ status: 'delivered', applied: true, d: true });
  });

  test('pedido ainda não vencido não é entregue', async () => {
    const evt = await insertEvent(t.pool, org, { capacity: 2 });
    const id = await buy(evt, CARD.approvedFast, createSimulatedGateway({ scale: 1 }));
    await processDueGatewayRequests(t.db);
    expect(await status(id)).toBe('pending');
    expect(await request(id)).toEqual({ status: 'scheduled', applied: null, d: false });
    await makeAllDue(t.pool);
    expect(await processDueGatewayRequests(t.db)).toBe(1);
    expect(await status(id)).toBe('confirmed');
  });

  test('respeita o limite por chamada', async () => {
    const evt = await insertEvent(t.pool, org, { capacity: 5 });
    for (let i = 0; i < 5; i++) await buy(evt, CARD.approvedFast);
    await makeAllDue(t.pool);
    expect(await processDueGatewayRequests(t.db, 3)).toBe(3);
    expect(await processDueGatewayRequests(t.db, 3)).toBe(2);
    expect(await processDueGatewayRequests(t.db, 3)).toBe(0);
  });

  test('pedidos vencidos com o worker parado são entregues no próximo passo (reinício)', async () => {
    const evt = await insertEvent(t.pool, org, { capacity: 3 });
    const a = await buy(evt, CARD.approvedSlow);
    const b = await buy(evt, CARD.declinedSlow);
    await t.pool.query(`update gateway_requests set respond_at = now() - interval '30 seconds' where ticket_id in ($1, $2)`, [a, b]);
    const w = startGatewayWorker(t.db, { intervalMs: 10 });
    try {
      await waitFor(async () => (await status(a)) === 'confirmed' && (await status(b)) === 'declined');
    } finally {
      await w.stop();
    }
    expect(await occupied(evt)).toBe(1);
  });
});

describe('startGatewayWorker', () => {
  test('entrega no laço e para com stop(); erros vão para onError e o laço continua', async () => {
    const evt = await insertEvent(t.pool, org, { capacity: 2 });
    const errors: unknown[] = [];
    const w = startGatewayWorker(t.db, { intervalMs: 10, onError: (e) => errors.push(e) });
    const id = await buy(evt, CARD.approvedFast);
    try {
      await waitFor(async () => (await status(id)) === 'confirmed');
    } finally {
      await w.stop();
    }
    const after = await buy(evt, CARD.approvedFast);
    await new Promise((r) => setTimeout(r, 150));
    expect(await status(after)).toBe('pending');
    expect(errors).toEqual([]);
    await drainGateway(t.db, t.pool);
  });

  test('erro num passo não derruba o laço', async () => {
    const errors: unknown[] = [];
    let calls = 0;
    const fakeDb = { transaction: async () => { calls++; throw new Error('falha simulada'); } } as unknown as typeof t.db;
    const w = startGatewayWorker(fakeDb, { intervalMs: 5, onError: (e) => errors.push(e) });
    await waitFor(async () => calls >= 3);
    await w.stop();
    expect(errors.length).toBeGreaterThanOrEqual(3);
  });
});
