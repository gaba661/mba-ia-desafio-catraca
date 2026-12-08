import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { loadEnv } from '../../src/config/env.js';
import { runSeed, SEED_PARTNER_KEY } from '../../src/db/seed.js';
import { buildApp } from '../../src/http/app.js';
import { cancelEvent } from '../../src/sales/cancel.js';
import { checkInvariants } from '../../src/sales/invariants.js';
import { insertEvent, insertOrganizer, openTestDb, truncateAll } from '../helpers/db.js';
import { CARD } from '../helpers/sales.js';

const env = loadEnv();
const t = openTestDb();
const KEY = SEED_PARTNER_KEY.key;
let app: FastifyInstance;
let org = '';
beforeAll(async () => {
  await truncateAll(t.pool);
  await runSeed(t.db, env);
  org = await insertOrganizer(t.pool);
  app = await buildApp({ db: t.db, env });
});
afterAll(async () => {
  expect(await checkInvariants(t.db)).toEqual([]);
  await app.close();
  await t.close();
});

const JSON_CT = { 'content-type': 'application/json' };
const auth = (extra: Record<string, string> = {}) => ({ 'x-api-key': KEY, ...extra });
const buyRaw = (eventId: string, payload: string, headers: Record<string, string> = auth(JSON_CT)) =>
  app.inject({ method: 'POST', url: `/api/partner/events/${eventId}/purchases`, headers, payload });
const buy = (eventId: string, card: string = CARD.approvedFast, email = 'ana@example.com') =>
  buyRaw(eventId, JSON.stringify({ buyerEmail: email, cardNumber: card }));
const line = (r: { statusCode: number; body: string }) => `${r.statusCode} ${r.body}`;

describe('autenticação', () => {
  test('sem chave, chave errada, vazia ou com sufixo: 401 nas três rotas, no caminho inexistente e antes do corpo', async () => {
    const evt = await insertEvent(t.pool, org, { capacity: 5 });
    const ok = await buy(evt);
    expect(ok.statusCode).toBe(202);
    const tkt = ok.json().ticketId as string;
    for (const h of [{}, { 'x-api-key': 'chave-errada' }, { 'x-api-key': '' }, { 'x-api-key': `${KEY}x` }] as Record<string, string>[]) {
      const rs = await Promise.all([
        app.inject({ method: 'GET', url: '/api/partner/events', headers: h }),
        app.inject({ method: 'GET', url: `/api/partner/tickets/${tkt}`, headers: h }),
        buyRaw(evt, JSON.stringify({ buyerEmail: 'b@example.com', cardNumber: CARD.approvedFast }), { ...h, ...JSON_CT }),
        buyRaw(evt, '{', { ...h, ...JSON_CT }),
        app.inject({ method: 'GET', url: '/api/partner/nada', headers: h }),
      ]);
      for (const r of rs) {
        expect(line(r)).toBe('401 {"error":"unauthorized"}');
        expect(r.headers['content-type']).toMatch(/^application\/json/);
      }
    }
    const c = await t.pool.query('select occupied, (select count(*)::int from tickets where event_id = $1) as n from events where id = $1', [evt]);
    expect(c.rows[0]).toEqual({ occupied: 1, n: 1 });
  });

  test('com chave, caminho inexistente → 404 JSON; páginas HTML fora do prefixo não exigem chave', async () => {
    const r = await app.inject({ method: 'GET', url: '/api/partner/nada', headers: auth() });
    expect(line(r)).toBe('404 {"error":"not_found"}');
    const home = await app.inject({ method: 'GET', url: '/' });
    expect(home.statusCode).toBe(200);
    const health = await app.inject({ method: 'GET', url: '/health' });
    expect(health.statusCode).toBe(200);
  });
});

describe('GET /api/partner/events', () => {
  test('formato exato, só publicados, startsAt em -03:00, vagas = lotação - ocupadas', async () => {
    const pub = await insertEvent(t.pool, org, { capacity: 3, priceCents: 2550 });
    await t.pool.query(`update events set name = 'Fuso', starts_at = '2027-03-06T00:30:00+00:00' where id = $1`, [pub]);
    const draft = await insertEvent(t.pool, org, { status: 'draft' });
    const canc = await insertEvent(t.pool, org, { status: 'cancelled' });
    const pub2 = await insertEvent(t.pool, org, { capacity: 2 });
    expect((await buy(pub)).statusCode).toBe(202);
    expect(await cancelEvent(t.db, pub2)).toBe(true);

    const r = await app.inject({ method: 'GET', url: '/api/partner/events', headers: auth() });
    expect(r.statusCode).toBe(200);
    expect(r.headers['content-type']).toMatch(/^application\/json/);
    const list = r.json() as Record<string, unknown>[];
    const ids = list.map((e) => e.id);
    expect(ids).toContain(pub);
    for (const id of [draft, canc, pub2]) expect(ids).not.toContain(id);
    expect(JSON.stringify(list.find((e) => e.id === pub))).toBe(
      `{"id":"${pub}","name":"Fuso","startsAt":"2027-03-05T21:30:00-03:00","priceCents":2550,"availableSeats":2}`,
    );
    for (const e of list) expect(Object.keys(e)).toEqual(['id', 'name', 'startsAt', 'priceCents', 'availableSeats']);
  });
});

describe('POST /api/partner/events/:id/purchases', () => {
  test('202 com formato exato e status pending', async () => {
    const evt = await insertEvent(t.pool, org, { capacity: 3, priceCents: 10000 });
    const r = await buy(evt, CARD.approvedSlow);
    expect(r.statusCode).toBe(202);
    expect(r.headers['content-type']).toMatch(/^application\/json/);
    const b = r.json();
    expect(Object.keys(b)).toEqual(['ticketId', 'code', 'status']);
    expect(b.status).toBe('pending');
    expect(b.code).toMatch(/^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{8}$/);
  });

  test.each([
    ['sem buyerEmail', '{"cardNumber":"4000000000000001"}', JSON_CT],
    ['sem cardNumber', '{"buyerEmail":"ana@example.com"}', JSON_CT],
    ['objeto vazio', '{}', JSON_CT],
    ['e-mail ruim', '{"buyerEmail":"ana","cardNumber":"4000000000000001"}', JSON_CT],
    ['cartão 123', '{"buyerEmail":"ana@example.com","cardNumber":"123"}', JSON_CT],
    ['cartão 15', '{"buyerEmail":"ana@example.com","cardNumber":"400000000000001"}', JSON_CT],
    ['cartão 17', '{"buyerEmail":"ana@example.com","cardNumber":"40000000000000011"}', JSON_CT],
    ['cartão com letra', '{"buyerEmail":"ana@example.com","cardNumber":"400000000000000a"}', JSON_CT],
    ['JSON malformado', '{"buyerEmail":', JSON_CT],
    ['corpo vazio', '', JSON_CT],
    ['array', '[]', JSON_CT],
    ['cartão com espaços', '{"buyerEmail":"ana@example.com","cardNumber":"4000 0000 0000 0001"}', JSON_CT],
    ['cartão número JSON', '{"buyerEmail":"ana@example.com","cardNumber":4000000000000001}', JSON_CT],
    ['text/plain', '{"buyerEmail":"ana@example.com","cardNumber":"4000000000000001"}', { 'content-type': 'text/plain' }],
    ['formulário', 'buyerEmail=ana%40example.com&cardNumber=4000000000000001', { 'content-type': 'application/x-www-form-urlencoded' }],
    ['tipo desconhecido', '{"buyerEmail":"ana@example.com","cardNumber":"4000000000000001"}', { 'content-type': 'application/xml' }],
    ['null', 'null', JSON_CT],
  ])('422 (%s) sem criar ingresso', async (_n, payload, ct) => {
    const evt = await insertEvent(t.pool, org, { capacity: 1 });
    const r = await buyRaw(evt, payload, auth(ct));
    expect(line(r)).toBe('422 {"error":"invalid_request"}');
    const c = await t.pool.query('select occupied, (select count(*)::int from tickets where event_id = $1) as n from events where id = $1', [evt]);
    expect(c.rows[0]).toEqual({ occupied: 0, n: 0 });
  });

  test('Content-Type JSON com charset é aceito', async () => {
    const evt = await insertEvent(t.pool, org, { capacity: 1 });
    const r = await buyRaw(evt, JSON.stringify({ buyerEmail: 'a@example.com', cardNumber: CARD.approvedFast }), auth({ 'content-type': 'application/json; charset=utf-8' }));
    expect(r.statusCode).toBe(202);
  });

  test('404 para inexistente, rascunho e cancelado; 422 vence 404', async () => {
    const draft = await insertEvent(t.pool, org, { status: 'draft' });
    const canc = await insertEvent(t.pool, org, { status: 'cancelled' });
    const pubc = await insertEvent(t.pool, org, { capacity: 2 });
    await cancelEvent(t.db, pubc);
    for (const id of ['evt_aaaaaaaaaaaa', 'nao-existe', draft, canc, pubc]) {
      expect(line(await buy(id))).toBe('404 {"error":"event_not_available"}');
    }
    expect(line(await buy('evt_aaaaaaaaaaaa', '123'))).toBe('422 {"error":"invalid_request"}');
    expect(line(await buy(draft, '123'))).toBe('422 {"error":"invalid_request"}');
  });

  test('409 sem vaga; 422 e 404 vencem 409', async () => {
    const evt = await insertEvent(t.pool, org, { capacity: 1 });
    expect((await buy(evt, CARD.approvedSlow)).statusCode).toBe(202);
    expect(line(await buy(evt))).toBe('409 {"error":"sold_out"}');
    expect(line(await buy(evt, '123'))).toBe('422 {"error":"invalid_request"}');
    await cancelEvent(t.db, evt);
    expect(line(await buy(evt))).toBe('404 {"error":"event_not_available"}');
  });
});

describe('GET /api/partner/tickets/:id', () => {
  test('formato exato, checkedIn, canal web e ticket_not_found', async () => {
    const evt = await insertEvent(t.pool, org, { capacity: 5 });
    const b = (await buy(evt)).json();
    const r = await app.inject({ method: 'GET', url: `/api/partner/tickets/${b.ticketId}`, headers: auth() });
    expect(r.statusCode).toBe(200);
    expect(r.headers['content-type']).toMatch(/^application\/json/);
    expect(r.body).toBe(`{"ticketId":"${b.ticketId}","code":"${b.code}","eventId":"${evt}","status":"pending","checkedIn":false}`);

    await t.pool.query('update tickets set checked_in_at = now() where id = $1', [b.ticketId]);
    const r2 = await app.inject({ method: 'GET', url: `/api/partner/tickets/${b.ticketId}`, headers: auth() });
    expect(r2.json()).toMatchObject({ checkedIn: true });

    const canc = await insertEvent(t.pool, org, { status: 'cancelled' });
    await t.pool.query(
      `insert into tickets (id, event_id, code, status, channel, user_id, price_cents)
       values ('tkt_webwebwebweb', $1, 'WEBWEB22', 'refunded', 'web', $2, 1000)`,
      [canc, org],
    );
    const r3 = await app.inject({ method: 'GET', url: '/api/partner/tickets/tkt_webwebwebweb', headers: auth() });
    expect(r3.body).toBe(`{"ticketId":"tkt_webwebwebweb","code":"WEBWEB22","eventId":"${canc}","status":"refunded","checkedIn":false}`);

    for (const id of ['tkt_aaaaaaaaaaaa', 'xyz', evt]) {
      const n = await app.inject({ method: 'GET', url: `/api/partner/tickets/${id}`, headers: auth() });
      expect(line(n)).toBe('404 {"error":"ticket_not_found"}');
    }
  });
});
