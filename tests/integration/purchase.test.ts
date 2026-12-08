import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { checkInvariants } from '../../src/sales/invariants.js';
import { CODE_ATTEMPTS, purchaseTicket, TicketCodeExhaustedError, type PurchaseBuyer } from '../../src/sales/purchase.js';
import { getEventAvailability, listOnSaleEvents } from '../../src/sales/availability.js';
import { findTicket } from '../../src/sales/tickets.js';
import { cancelEvent } from '../../src/sales/cancel.js';
import { insertEvent, insertOrganizer, openTestDb, truncateAll } from '../helpers/db.js';
import { CARD, testGateway } from '../helpers/sales.js';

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

const partner = (email = 'ana@example.com') => ({ channel: 'partner' as const, email });
const buy = (eventId: string, cardNumber: string = CARD.approvedFast, buyer: PurchaseBuyer = partner()) =>
  purchaseTicket({ db: t.db, gateway }, { eventId, cardNumber, buyer });

async function counts(eventId: string): Promise<{ occupied: number; tickets: number; requests: number }> {
  const r = await t.pool.query(
    `select occupied,
            (select count(*)::int from tickets where event_id = $1) as tickets,
            (select count(*)::int from gateway_requests g join tickets k on k.id = g.ticket_id where k.event_id = $1) as requests
       from events where id = $1`,
    [eventId],
  );
  return r.rows[0] ?? { occupied: -1, tickets: 0, requests: 0 };
}

describe('purchaseTicket', () => {
  test('sucesso: ingresso pendente com canal, e-mail, preço e código; pedido agendado; occupied + 1', async () => {
    const evt = await insertEvent(t.pool, org, { capacity: 3, priceCents: 10000 });
    const r = await buy(evt, CARD.approvedSlow, partner(' ana@example.com '));
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.ticket).toMatchObject({ eventId: evt, status: 'pending', priceCents: 10000 });
    expect(r.ticket.id).toMatch(/^tkt_[a-z2-7]{12}$/);
    expect(r.ticket.code).toMatch(/^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{8}$/);
    const tk = await t.pool.query('select status, channel, user_id, buyer_email, price_cents, code from tickets where id = $1', [r.ticket.id]);
    expect(tk.rows[0]).toEqual({
      status: 'pending', channel: 'partner', user_id: null, buyer_email: 'ana@example.com', price_cents: 10000, code: r.ticket.code,
    });
    const g = await t.pool.query(
      `select status, outcome, applied, extract(epoch from respond_at - created_at)::float as d from gateway_requests where ticket_id = $1`,
      [r.ticket.id],
    );
    expect(g.rows[0]).toMatchObject({ status: 'scheduled', outcome: 'approved', applied: null });
    expect(g.rows[0].d).toBeGreaterThanOrEqual(0.31 - 0.01);
    expect(g.rows[0].d).toBeLessThanOrEqual(0.37 + 0.01);
    expect(await counts(evt)).toEqual({ occupied: 1, tickets: 1, requests: 1 });
    expect(await findTicket(t.db, r.ticket.id)).toEqual({
      ticketId: r.ticket.id, code: r.ticket.code, eventId: evt, status: 'pending', checkedIn: false,
    });
  });

  test('canal web grava user_id e não e-mail', async () => {
    const evt = await insertEvent(t.pool, org, { capacity: 2 });
    const r = await buy(evt, CARD.approvedFast, { channel: 'web', userId: org });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const tk = await t.pool.query('select channel, user_id, buyer_email from tickets where id = $1', [r.ticket.id]);
    expect(tk.rows[0]).toEqual({ channel: 'web', user_id: org, buyer_email: null });
  });

  test('preço alterado depois vale só para a compra seguinte', async () => {
    const evt = await insertEvent(t.pool, org, { capacity: 3, priceCents: 10000 });
    const a = await buy(evt);
    await t.pool.query('update events set price_cents = 15000 where id = $1', [evt]);
    const b = await buy(evt);
    expect(a.ok && a.ticket.priceCents).toBe(10000);
    expect(b.ok && b.ticket.priceCents).toBe(15000);
    const r = await t.pool.query('select price_cents from tickets where event_id = $1 order by created_at', [evt]);
    expect(r.rows.map((x) => x.price_cents)).toEqual([10000, 15000]);
  });

  test.each([
    ['cartão curto', { cardNumber: '123', buyer: partner() }],
    ['cartão com espaço', { cardNumber: '4000 0000 0000 0001', buyer: partner() }],
    ['e-mail inválido', { cardNumber: CARD.approvedFast, buyer: partner('ana') }],
    ['web sem usuário', { cardNumber: CARD.approvedFast, buyer: { channel: 'web' as const, userId: '' } }],
  ])('invalid_request (%s) não toca no banco', async (_n, inp) => {
    const evt = await insertEvent(t.pool, org, { capacity: 1 });
    const r = await purchaseTicket({ db: t.db, gateway }, { eventId: evt, ...inp });
    expect(r).toEqual({ ok: false, error: 'invalid_request' });
    expect(await counts(evt)).toEqual({ occupied: 0, tickets: 0, requests: 0 });
  });

  test('invalid_request vence event_not_available', async () => {
    expect(await buy('evt_inexistente', '123')).toEqual({ ok: false, error: 'invalid_request' });
  });

  test('event_not_available: inexistente, rascunho e cancelado', async () => {
    const draft = await insertEvent(t.pool, org, { status: 'draft' });
    const canc = await insertEvent(t.pool, org, { status: 'cancelled' });
    for (const id of ['evt_aaaaaaaaaaaa', 'nao-existe', draft, canc]) {
      expect(await buy(id)).toEqual({ ok: false, error: 'event_not_available' });
    }
    expect(await counts(draft)).toEqual({ occupied: 0, tickets: 0, requests: 0 });
    expect(await counts(canc)).toEqual({ occupied: 0, tickets: 0, requests: 0 });
  });

  test('sold_out com lotação cheia; 404 vence 409 depois de cancelar', async () => {
    const evt = await insertEvent(t.pool, org, { capacity: 1 });
    expect((await buy(evt)).ok).toBe(true);
    expect(await buy(evt)).toEqual({ ok: false, error: 'sold_out' });
    expect(await counts(evt)).toEqual({ occupied: 1, tickets: 1, requests: 1 });
    expect(await cancelEvent(t.db, evt)).toBe(true);
    expect(await buy(evt)).toEqual({ ok: false, error: 'event_not_available' });
  });

  test('colisão de código: gera outro e a compra passa', async () => {
    const evt = await insertEvent(t.pool, org, { capacity: 3 });
    const first = await purchaseTicket({ db: t.db, gateway, newCode: () => 'CCCCCCC2' }, { eventId: evt, cardNumber: CARD.approvedFast, buyer: partner() });
    expect(first.ok).toBe(true);
    const seq = ['CCCCCCC2', 'CCCCCCC2', 'CCCCCCC3'];
    const r = await purchaseTicket(
      { db: t.db, gateway, newCode: () => seq.shift() ?? 'ZZZZZZZZ' },
      { eventId: evt, cardNumber: CARD.approvedFast, buyer: partner() },
    );
    expect(r.ok && r.ticket.code).toBe('CCCCCCC3');
    expect(await counts(evt)).toEqual({ occupied: 2, tickets: 2, requests: 2 });
  });

  test(`${CODE_ATTEMPTS} colisões seguidas: erro, sem ingresso e sem vaga presa`, async () => {
    const evt = await insertEvent(t.pool, org, { capacity: 3 });
    expect((await purchaseTicket({ db: t.db, gateway, newCode: () => 'DDDDDDD2' }, { eventId: evt, cardNumber: CARD.approvedFast, buyer: partner() })).ok).toBe(true);
    let calls = 0;
    await expect(
      purchaseTicket({ db: t.db, gateway, newCode: () => (calls++, 'DDDDDDD2') }, { eventId: evt, cardNumber: CARD.approvedFast, buyer: partner() }),
    ).rejects.toBeInstanceOf(TicketCodeExhaustedError);
    expect(calls).toBe(CODE_ATTEMPTS);
    expect(await counts(evt)).toEqual({ occupied: 1, tickets: 1, requests: 1 });
  });

  test('nenhuma coluna guarda o número do cartão', async () => {
    const evt = await insertEvent(t.pool, org, { capacity: 2 });
    const card = '4000000000007771';
    expect((await buy(evt, card)).ok).toBe(true);
    const r = await t.pool.query(
      `select (select count(*)::int from tickets t where row_to_json(t)::text like $1)
            + (select count(*)::int from gateway_requests g where row_to_json(g)::text like $1) as n`,
      [`%${card}%`],
    );
    expect(r.rows[0].n).toBe(0);
  });
});

describe('disponibilidade', () => {
  test('listOnSaleEvents só publicados, com vagas; getEventAvailability de qualquer status', async () => {
    const pub = await insertEvent(t.pool, org, { capacity: 4 });
    const draft = await insertEvent(t.pool, org, { status: 'draft' });
    const canc = await insertEvent(t.pool, org, { status: 'cancelled', capacity: 3 });
    expect((await buy(pub)).ok).toBe(true);
    const list = await listOnSaleEvents(t.db);
    const ids = list.map((e) => e.id);
    expect(ids).toContain(pub);
    expect(ids).not.toContain(draft);
    expect(ids).not.toContain(canc);
    expect(list.find((e) => e.id === pub)).toMatchObject({ capacity: 4, occupied: 1, availableSeats: 3 });
    expect(await getEventAvailability(t.db, pub)).toEqual({ status: 'published', capacity: 4, occupied: 1, availableSeats: 3 });
    expect(await getEventAvailability(t.db, canc)).toMatchObject({ status: 'cancelled', availableSeats: 0 });
    expect(await getEventAvailability(t.db, 'evt_nada')).toBeNull();
    expect(await findTicket(t.db, 'tkt_nada')).toBeNull();
  });
});
