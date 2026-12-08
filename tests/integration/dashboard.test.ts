// Painel (R12) com Postgres real: os seis números a partir de ingressos em todos os status, check-in, preço
// gravado por ingresso (Receita), evento cancelado e isolamento por dono.
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { getDashboard } from '../../src/events/dashboard.js';
import { cancelOwnEvent, updateOwnEvent } from '../../src/events/organizer-events.js';
import { checkInvariants } from '../../src/sales/invariants.js';
import { purchaseTicket } from '../../src/sales/purchase.js';
import { insertEvent, insertOrganizer, openTestDb, truncateAll } from '../helpers/db.js';
import { CARD, drainGateway, makeAllDue, testGateway } from '../helpers/sales.js';

const t = openTestDb();
const gateway = testGateway();
let orgA = '';
let orgB = '';
let buyer = '';

beforeAll(async () => {
  await truncateAll(t.pool);
  orgA = await insertOrganizer(t.pool);
  orgB = await insertOrganizer(t.pool);
  buyer = 'usr_dashbuyer01';
  await t.pool.query(
    `insert into users (id, name, email, password_hash, role) values ($1, 'Comprador', 'comprador@test.test', 'x', 'participant')`,
    [buyer],
  );
});
afterAll(async () => {
  expect(await checkInvariants(t.db)).toEqual([]);
  await t.close();
});

let n = 0;
/** Ingresso web inserido direto (sem pedido ao gateway), mantendo I1 (occupied acompanha pendentes + confirmados). */
async function insertTicket(
  eventId: string,
  status: 'pending' | 'confirmed' | 'declined' | 'cancelled' | 'refunded',
  priceCents: number,
  checkedIn = false,
): Promise<string> {
  const id = `tkt_d${String(n).padStart(11, '0')}`;
  const code = `D${String(n++).padStart(7, '0')}`;
  await t.pool.query(
    `insert into tickets (id, event_id, code, status, channel, user_id, price_cents, checked_in_at)
     values ($1, $2, $3, $4, 'web', $5, $6, case when $7 then now() else null end)`,
    [id, eventId, code, status, buyer, priceCents, checkedIn],
  );
  if (status === 'pending' || status === 'confirmed') {
    await t.pool.query('update events set occupied = occupied + 1 where id = $1', [eventId]);
  }
  return id;
}

async function buy(eventId: string, card: string): Promise<string> {
  const r = await purchaseTicket({ db: t.db, gateway }, {
    eventId, cardNumber: card, buyer: { channel: 'partner', email: 'p@example.com' },
  });
  if (!r.ok) throw new Error(r.error);
  return r.ticket.id;
}

describe('getDashboard', () => {
  test('evento novo: zeros e Vagas disponíveis = lotação', async () => {
    const e = await insertEvent(t.pool, orgA, { capacity: 7, status: 'draft' });
    expect(await getDashboard(t.db, orgA, e)).toEqual({
      confirmed: 0, pending: 0, checkIns: 0, availableSeats: 7, revenueCents: 0, refunded: 0,
    });
  });

  test('os seis números com ingressos em todos os status e check-in', async () => {
    const e = await insertEvent(t.pool, orgA, { capacity: 10, priceCents: 2550 });
    await insertTicket(e, 'confirmed', 2550, true);
    await insertTicket(e, 'confirmed', 2550);
    await insertTicket(e, 'confirmed', 1000);
    await insertTicket(e, 'pending', 2550);
    await insertTicket(e, 'declined', 2550);
    await insertTicket(e, 'declined', 2550);
    await insertTicket(e, 'pending', 2550, true); // check-in só conta em confirmado
    expect(await getDashboard(t.db, orgA, e)).toEqual({
      confirmed: 3, pending: 2, checkIns: 1, availableSeats: 5, revenueCents: 6100, refunded: 0,
    });
  });

  test('mudança de preço entre compras: Receita soma o preço de cada ingresso (R$ 350,00)', async () => {
    const e = await insertEvent(t.pool, orgA, { capacity: 2, priceCents: 10000 });
    for (const card of [CARD.approvedFast, CARD.declinedFast, CARD.approvedFast]) {
      await buy(e, card);
      await makeAllDue(t.pool);
      await drainGateway(t.db, t.pool);
    }
    const r = await updateOwnEvent(t.db, orgA, e, {
      name: 'Evento teste', venue: 'Local', startsAt: '2099-01-01T21:00', capacity: '3', price: '150,00',
    });
    expect(r).toEqual({ ok: true });
    await buy(e, CARD.approvedFast);
    await makeAllDue(t.pool);
    await drainGateway(t.db, t.pool);
    expect(await getDashboard(t.db, orgA, e)).toEqual({
      confirmed: 3, pending: 0, checkIns: 0, availableSeats: 0, revenueCents: 35000, refunded: 0,
    });
  });

  test('evento cancelado: Vagas 0, confirmados viram Estornados, pendentes somem', async () => {
    const e = await insertEvent(t.pool, orgA, { capacity: 5, priceCents: 5000 });
    await insertTicket(e, 'confirmed', 5000);
    await insertTicket(e, 'pending', 5000);
    expect(await cancelOwnEvent(t.db, orgA, e)).toBe('cancelled');
    expect(await getDashboard(t.db, orgA, e)).toEqual({
      confirmed: 0, pending: 0, checkIns: 0, availableSeats: 0, revenueCents: 0, refunded: 1,
    });
  });

  test('evento de outro dono ou inexistente → null', async () => {
    const e = await insertEvent(t.pool, orgA);
    expect(await getDashboard(t.db, orgB, e)).toBeNull();
    expect(await getDashboard(t.db, orgA, 'evt_aaaaaaaaaaaa')).toBeNull();
  });
});
