import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { cancelEvent } from '../../src/sales/cancel.js';
import { checkInvariants } from '../../src/sales/invariants.js';
import { purchaseTicket } from '../../src/sales/purchase.js';
import { insertEvent, insertOrganizer, openTestDb, truncateAll } from '../helpers/db.js';
import { CARD, drainGateway, makeAllDue, testGateway } from '../helpers/sales.js';
import { createSimulatedGateway } from '../../src/sales/gateway.js';
import { processDueGatewayRequests } from '../../src/sales/gateway-worker.js';

const t = openTestDb();
let org = '';
beforeAll(async () => {
  await truncateAll(t.pool);
  org = await insertOrganizer(t.pool);
});
afterAll(async () => {
  expect(await checkInvariants(t.db)).toEqual([]);
  await t.close();
});

async function buy(eventId: string, cardNumber: string, scale?: number): Promise<string> {
  const gateway = scale === undefined ? testGateway() : createSimulatedGateway({ scale });
  const r = await purchaseTicket({ db: t.db, gateway }, { eventId, cardNumber, buyer: { channel: 'partner', email: 'c@example.com' } });
  if (!r.ok) throw new Error(r.error);
  return r.ticket.id;
}
const statuses = async (ids: string[]) =>
  Promise.all(ids.map(async (id) => (await t.pool.query('select status from tickets where id = $1', [id])).rows[0]?.status));

describe('cancelamento com o worker (R11)', () => {
  test('confirmado → refunded, pendentes → cancelled; respostas tardias não mudam nada', async () => {
    const evt = await insertEvent(t.pool, org, { capacity: 5 });
    const confirmed = await buy(evt, CARD.approvedFast);
    await drainGateway(t.db, t.pool);
    // lentos em escala real: continuam agendados durante o cancelamento
    const lateOk = await buy(evt, CARD.approvedSlow, 1);
    const lateNo = await buy(evt, CARD.declinedSlow, 1);
    expect(await statuses([confirmed, lateOk, lateNo])).toEqual(['confirmed', 'pending', 'pending']);

    expect(await cancelEvent(t.db, evt)).toBe(true);
    expect(await statuses([confirmed, lateOk, lateNo])).toEqual(['refunded', 'cancelled', 'cancelled']);

    await makeAllDue(t.pool);
    expect(await processDueGatewayRequests(t.db)).toBe(2);
    expect(await statuses([confirmed, lateOk, lateNo])).toEqual(['refunded', 'cancelled', 'cancelled']);
    const g = await t.pool.query(
      'select ticket_id, status, applied from gateway_requests where ticket_id = any($1) order by ticket_id',
      [[confirmed, lateOk, lateNo]],
    );
    const byId = Object.fromEntries(g.rows.map((r) => [r.ticket_id, `${r.status}|${r.applied}`]));
    expect(byId).toEqual({ [confirmed]: 'delivered|true', [lateOk]: 'delivered|false', [lateNo]: 'delivered|false' });
    const e = await t.pool.query('select status, occupied from events where id = $1', [evt]);
    expect(e.rows[0]).toEqual({ status: 'cancelled', occupied: 0 });
    expect(await cancelEvent(t.db, evt)).toBe(false);
  });

  test('recusa tardia não devolve vaga de evento cancelado', async () => {
    const evt = await insertEvent(t.pool, org, { capacity: 2 });
    const id = await buy(evt, CARD.declinedFast, 1);
    expect(await cancelEvent(t.db, evt)).toBe(true);
    await makeAllDue(t.pool);
    await drainGateway(t.db, t.pool);
    expect(await statuses([id])).toEqual(['cancelled']);
    expect((await t.pool.query('select occupied from events where id = $1', [evt])).rows[0].occupied).toBe(0);
  });
});
