// "Meus ingressos" (F05, R09): consulta por user_id e página GET /meus-ingressos.
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { loadEnv } from '../../src/config/env.js';
import { runSeed } from '../../src/db/seed.js';
import { newId } from '../../src/domain/ids.js';
import { buildApp } from '../../src/http/app.js';
import { PARTICIPANT_ONLY } from '../../src/http/guards.js';
import { createSession, SESSION_COOKIE } from '../../src/http/session.js';
import { cancelEvent } from '../../src/sales/cancel.js';
import { checkInvariants } from '../../src/sales/invariants.js';
import { listMyTickets } from '../../src/sales/my-tickets.js';
import { purchaseTicket } from '../../src/sales/purchase.js';
import { insertEvent, insertOrganizer, openTestDb, truncateAll } from '../helpers/db.js';
import { CARD, drainGateway, makeAllDue, TEST_SCALE, testGateway } from '../helpers/sales.js';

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

describe('GET /meus-ingressos', () => {
  let app: FastifyInstance;
  beforeAll(async () => {
    app = await buildApp({ db: t.db, env: { ...env, GATEWAY_DELAY_SCALE: TEST_SCALE } });
  });
  afterAll(async () => {
    await app.close();
  });
  const page = (token?: string) =>
    app.inject({ method: 'GET', url: '/meus-ingressos', cookies: token ? { [SESSION_COOKIE]: token } : {} });
  const buyWeb = (token: string, eventId: string, cardNumber: string) =>
    app.inject({
      method: 'POST', url: `/eventos/${eventId}/comprar`, cookies: { [SESSION_COOKIE]: token },
      headers: { 'content-type': 'application/x-www-form-urlencoded' }, payload: `cardNumber=${cardNumber}`,
    });

  test('lista vazia para conta nova; depois da compra pela vitrine, o ingresso pendente e, após o gateway, confirmado', async () => {
    const id = await insertParticipant('nova.mt@example.com', 'Nova Conta');
    const tk = await createSession(t.db, id);
    const empty = await page(tk);
    expect(empty.statusCode).toBe(200);
    expect(empty.headers['content-type']).toMatch(/^text\/html; charset=utf-8/);
    expect(empty.headers['cache-control']).toBe('no-store');
    expect(empty.body).toContain('<h1>Meus ingressos</h1>');
    expect(empty.body).toContain('Você ainda não tem ingressos.');

    const e = await insertEvent(t.pool, org, { capacity: 2, priceCents: 10000 });
    const r = await buyWeb(tk, e, CARD.approvedFast);
    expect(r.statusCode).toBe(303);
    const { rows } = await t.pool.query('select code from tickets where event_id = $1', [e]);
    const code = rows[0].code as string;
    const p1 = await page(tk);
    expect(p1.body).toMatch(new RegExp(`<tr><td>Evento teste</td>.*pendente.*\\n<td><code>${code}</code></td><td>R\\$ 100,00</td></tr>`));
    await settle();
    const p2 = await page(tk);
    expect(p2.body).toContain(`<span class="status status-confirmed">confirmado</span>`);
    expect(p2.body).toContain(`<code>${code}</code>`);
    expect(p2.body).not.toContain('Você ainda não tem ingressos.');
  });

  test('rótulos exatos dos cinco status; sem text-transform; ingresso da API com o mesmo e-mail ausente', async () => {
    const id = await insertParticipant('cinco.mt@example.com');
    const tk = await createSession(t.db, id);
    const a = await insertEvent(t.pool, org, { capacity: 10 });
    const b = await insertEvent(t.pool, org, { capacity: 10 });
    await buyWeb(tk, a, CARD.approvedFast);
    await buyWeb(tk, a, CARD.declinedFast);
    await buyWeb(tk, b, CARD.approvedFast);
    await settle();
    await buyWeb(tk, b, CARD.approvedSlow);
    await cancelEvent(t.db, b);
    await buyWeb(tk, a, CARD.approvedSlow);
    const api = await purchaseTicket(
      { db: t.db, gateway },
      { eventId: a, cardNumber: CARD.approvedFast, buyer: { channel: 'partner', email: 'cinco.mt@example.com' } },
    );
    if (!api.ok) throw new Error('compra da API falhou');

    const r = await page(tk);
    expect(r.statusCode).toBe(200);
    const labels = [...r.body.matchAll(/<span class="status status-[a-z]+">([^<]*)<\/span>/g)].map((m) => m[1]);
    expect(labels).toEqual(['pendente', 'cancelado', 'estornado', 'recusado', 'confirmado']);
    const mine = await t.pool.query('select code from tickets where user_id = $1', [id]);
    for (const row of mine.rows) expect(r.body).toContain(`<code>${row.code}</code>`);
    expect(r.body).not.toContain(api.ticket.code);
    expect(r.body).not.toMatch(/text-transform/i);
  });

  test('dois participantes não veem os ingressos um do outro', async () => {
    const x = await insertParticipant('ana.mt@example.com', 'Ana MT');
    const y = await insertParticipant('bia.mt@example.com', 'Bia MT');
    const tx = await createSession(t.db, x);
    const ty = await createSession(t.db, y);
    const e = await insertEvent(t.pool, org, { capacity: 5 });
    await buyWeb(tx, e, CARD.approvedSlow);
    await buyWeb(ty, e, CARD.approvedSlow);
    const cx = (await t.pool.query('select code from tickets where user_id = $1', [x])).rows[0].code as string;
    const cy = (await t.pool.query('select code from tickets where user_id = $1', [y])).rows[0].code as string;
    const px = await page(tx);
    const py = await page(ty);
    expect(px.body).toContain(cx);
    expect(px.body).not.toContain(cy);
    expect(py.body).toContain(cy);
    expect(py.body).not.toContain(cx);
  });

  test('visitante → 302 /entrar?next=%2Fmeus-ingressos; organizador → 403 sem ingressos', async () => {
    const v = await page();
    expect(v.statusCode).toBe(302);
    expect(v.headers.location).toBe('/entrar?next=%2Fmeus-ingressos');
    const orgToken = await createSession(t.db, org);
    const o = await page(orgToken);
    expect(o.statusCode).toBe(403);
    expect(o.body).toContain(PARTICIPANT_ONLY);
    expect(o.body).not.toContain('<code>');
  });
});
