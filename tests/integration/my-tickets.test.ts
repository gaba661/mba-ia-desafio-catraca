// "Meus ingressos" (F05, R09): consulta por user_id e página GET /meus-ingressos.
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { loadEnv } from '../../src/config/env.js';
import { runSeed } from '../../src/db/seed.js';
import { newId } from '../../src/domain/ids.js';
import { cancelEvent } from '../../src/sales/cancel.js';
import { checkInvariants } from '../../src/sales/invariants.js';
import { listMyTickets } from '../../src/sales/my-tickets.js';
import { purchaseTicket } from '../../src/sales/purchase.js';
import { insertEvent, insertOrganizer, openTestDb, truncateAll } from '../helpers/db.js';
import { CARD, drainGateway, makeAllDue, testGateway } from '../helpers/sales.js';

const env = loadEnv();
const t = openTestDb();
const gateway = testGateway();
let org = '';

async function insertParticipant(email: string, name = 'Pessoa teste'): Promise<string> {
  const id = newId('usr');
  await t.pool.query(
    `insert into users (id, name, email, password_hash, role) values ($1, $2, $3, 'x', 'participant')`,
    [id, name, email],
  );
  return id;
}

async function webBuy(eventId: string, userId: string, cardNumber: string): Promise<{ id: string; code: string }> {
  const r = await purchaseTicket({ db: t.db, gateway }, { eventId, cardNumber, buyer: { channel: 'web', userId } });
  if (!r.ok) throw new Error(`compra falhou: ${r.error}`);
  return { id: r.ticket.id, code: r.ticket.code };
}

async function settle(): Promise<void> {
  await makeAllDue(t.pool);
  await drainGateway(t.db, t.pool);
}

beforeAll(async () => {
  await truncateAll(t.pool);
  await runSeed(t.db, env);
  org = await insertOrganizer(t.pool);
});
afterAll(async () => {
  expect(await checkInvariants(t.db)).toEqual([]);
  await t.close();
});

describe('listMyTickets', () => {
  test('só os ingressos da conta, nos cinco status, com evento cancelado, mais recente primeiro', async () => {
    const me = await insertParticipant('eu.mt@example.com');
    const other = await insertParticipant('outro.mt@example.com');
    const a = await insertEvent(t.pool, org, { capacity: 10, priceCents: 4550 });
    const b = await insertEvent(t.pool, org, { capacity: 10, priceCents: 1000 });

    const confirmed = await webBuy(a, me, CARD.approvedFast);
    const declined = await webBuy(a, me, CARD.declinedFast);
    await settle();
    const refunded = await webBuy(b, me, CARD.approvedFast);
    await settle();
    const cancelled = await webBuy(b, me, CARD.approvedSlow);
    await webBuy(a, other, CARD.approvedFast);
    // compra da API com o mesmo e-mail da conta: não é da conta
    const api = await purchaseTicket(
      { db: t.db, gateway },
      { eventId: a, cardNumber: CARD.approvedFast, buyer: { channel: 'partner', email: 'eu.mt@example.com' } },
    );
    expect(api.ok).toBe(true);
    expect(await cancelEvent(t.db, b)).toBe(true);
    const pending = await webBuy(a, me, CARD.approvedSlow);

    const list = await listMyTickets(t.db, me);
    expect(list.map((x) => [x.code, x.status])).toEqual([
      [pending.code, 'pending'],
      [cancelled.code, 'cancelled'],
      [refunded.code, 'refunded'],
      [declined.code, 'declined'],
      [confirmed.code, 'confirmed'],
    ]);
    const first = list[0]!;
    expect(first).toMatchObject({ id: pending.id, eventId: a, eventName: 'Evento teste', eventVenue: 'Local', priceCents: 4550 });
    expect(first.eventStartsAt).toBeInstanceOf(Date);
    expect(first.createdAt).toBeInstanceOf(Date);
    expect(list.find((x) => x.code === refunded.code)).toMatchObject({ eventId: b, priceCents: 1000 });
  });

  test('conta sem ingressos → lista vazia; outra conta não vê os ingressos da primeira', async () => {
    const x = await insertParticipant('x.mt@example.com');
    const y = await insertParticipant('y.mt@example.com');
    const e = await insertEvent(t.pool, org, { capacity: 3 });
    expect(await listMyTickets(t.db, y)).toEqual([]);
    const tk = await webBuy(e, x, CARD.approvedSlow);
    expect((await listMyTickets(t.db, x)).map((r) => r.id)).toEqual([tk.id]);
    expect(await listMyTickets(t.db, y)).toEqual([]);
  });
});
