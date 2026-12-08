// Vitrine, página do evento e compra pelo navegador (F05), com Postgres real e inject().
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import type { FastifyInstance, LightMyRequestResponse } from 'fastify';
import { loadEnv } from '../../src/config/env.js';
import { runSeed } from '../../src/db/seed.js';
import { SOLD_OUT, TEXT } from '../../src/domain/messages.js';
import { buildApp } from '../../src/http/app.js';
import { PARTICIPANT_ONLY } from '../../src/http/guards.js';
import { createSession, SESSION_COOKIE } from '../../src/http/session.js';
import { cancelEvent } from '../../src/sales/cancel.js';
import { checkInvariants } from '../../src/sales/invariants.js';
import { purchaseTicket } from '../../src/sales/purchase.js';
import { insertEvent, openTestDb, truncateAll } from '../helpers/db.js';
import { CARD, TEST_SCALE, testGateway } from '../helpers/sales.js';

const env = { ...loadEnv(), GATEWAY_DELAY_SCALE: TEST_SCALE };
const t = openTestDb();
let app: FastifyInstance;
const tokens: Record<'orgA' | 'orgB' | 'par', string> = { orgA: '', orgB: '', par: '' };
const ids: Record<'orgA' | 'orgB' | 'par', string> = { orgA: '', orgB: '', par: '' };
let seq = 0;

async function userId(email: string): Promise<string> {
  const r = await t.pool.query('select id from users where email = $1', [email]);
  return r.rows[0].id;
}

type Status = 'draft' | 'published' | 'cancelled';
async function mkEvent(
  opts: { org?: string; capacity?: number; priceCents?: number; status?: Status; startsAt?: string } = {},
): Promise<{ id: string; name: string; venue: string }> {
  const n = ++seq;
  const name = `Show ${n} vitrine`;
  const venue = `Sala ${n} vitrine`;
  const id = await insertEvent(t.pool, opts.org ?? ids.orgA, {
    capacity: opts.capacity ?? 3, priceCents: opts.priceCents ?? 1000, status: opts.status ?? 'published',
  });
  await t.pool.query('update events set name = $2, venue = $3, starts_at = coalesce($4::timestamptz, starts_at) where id = $1', [
    id, name, venue, opts.startsAt ?? null,
  ]);
  return { id, name, venue };
}

const cookies = (who?: keyof typeof tokens): Record<string, string> => (who ? { [SESSION_COOKIE]: tokens[who] } : {});
const get = (url: string, who?: keyof typeof tokens) => app.inject({ method: 'GET', url, cookies: cookies(who) });
const buy = (eventId: string, card: string | null, who?: keyof typeof tokens, headers: Record<string, string> = {}) =>
  app.inject({
    method: 'POST',
    url: `/eventos/${eventId}/comprar`,
    cookies: cookies(who),
    headers: { 'content-type': 'application/x-www-form-urlencoded', ...headers },
    payload: card === null ? 'x=1' : new URLSearchParams({ cardNumber: card }).toString(),
  });

async function counts(eventId: string): Promise<{ occupied: number; tickets: number; requests: number }> {
  const r = await t.pool.query(
    `select occupied,
            (select count(*)::int from tickets where event_id = $1) as tickets,
            (select count(*)::int from gateway_requests g join tickets k on k.id = g.ticket_id where k.event_id = $1) as requests
       from events where id = $1`,
    [eventId],
  );
  return r.rows[0];
}

function card(body: string, eventId: string): string {
  const start = body.indexOf(`<a href="/eventos/${eventId}"`);
  if (start < 0) return '';
  const end = body.indexOf('</li>', start);
  return body.slice(start, end);
}

const expectHtml = (r: LightMyRequestResponse) => {
  expect(r.headers['content-type']).toMatch(/^text\/html; charset=utf-8/);
  expect(r.headers['cache-control']).toBe('no-store');
};

beforeAll(async () => {
  await truncateAll(t.pool);
  await runSeed(t.db, env);
  ids.orgA = await userId('org.a@catraca.test');
  ids.orgB = await userId('org.b@catraca.test');
  ids.par = await userId('participante@catraca.test');
  for (const k of ['orgA', 'orgB', 'par'] as const) tokens[k] = await createSession(t.db, ids[k]);
  app = await buildApp({ db: t.db, env });
});
afterAll(async () => {
  expect(await checkInvariants(t.db)).toEqual([]);
  await app.close();
  await t.close();
});

describe('GET / (vitrine)', () => {
  test('sem eventos: mensagem de vitrine vazia', async () => {
    const r = await get('/');
    expect(r.statusCode).toBe(200);
    expectHtml(r);
    expect(r.body).toContain('<h1>Eventos à venda</h1>');
    expect(r.body).toContain('<p>Nenhum evento à venda no momento.</p>');
  });

  test('sem login lista só publicados (de qualquer organizador), com os cinco dados; lotado com esgotado', async () => {
    const a = await mkEvent({ capacity: 3, priceCents: 12345, startsAt: '2026-12-15T21:00:00-03:00' });
    const b = await mkEvent({ org: ids.orgB, capacity: 2, priceCents: 5000 });
    const d = await mkEvent({ status: 'draft' });
    const c = await mkEvent({ status: 'cancelled' });
    const full = await mkEvent({ capacity: 1 });
    expect((await buy(full.id, CARD.approvedSlow, 'par')).statusCode).toBe(303);

    const r = await get('/');
    expect(r.statusCode).toBe(200);
    expectHtml(r);
    const ca = card(r.body, a.id);
    expect(ca).toContain(a.name);
    expect(ca).toContain(a.venue);
    expect(ca).toContain('15/12/2026 21:00');
    expect(ca).toContain('R$ 123,45');
    expect(ca).toContain('<dt>Vagas disponíveis</dt><dd>3</dd>');
    expect(ca).not.toContain(SOLD_OUT);
    const cb = card(r.body, b.id);
    expect(cb).toContain(b.name);
    expect(cb).toContain('R$ 50,00');
    expect(cb).toContain('<dd>2</dd>');
    const cf = card(r.body, full.id);
    expect(cf).toContain(full.name);
    expect(cf).toContain(SOLD_OUT);
    for (const s of [d.id, d.name, d.venue, c.id, c.name, c.venue]) expect(r.body).not.toContain(s);
    expect(r.body).not.toContain('Nenhum evento à venda');

    for (const who of ['par', 'orgA'] as const) {
      const l = await get('/', who);
      expect(l.statusCode).toBe(200);
      expect(card(l.body, a.id)).toContain(a.name);
      expect(l.body).not.toContain(d.name);
    }
  });
});

describe('GET /eventos/:id', () => {
  test('publicado: dados e formulário de compra; lotado: esgotado sem formulário', async () => {
    const e = await mkEvent({ capacity: 2, priceCents: 9990 });
    const r = await get(`/eventos/${e.id}`);
    expect(r.statusCode).toBe(200);
    expectHtml(r);
    expect(r.body).toContain(`<h1>${e.name}</h1>`);
    expect(r.body).toContain(e.venue);
    expect(r.body).toContain('R$ 99,90');
    expect(r.body).toContain('<dt>Vagas disponíveis</dt><dd>2</dd>');
    expect(r.body).toContain(`action="/eventos/${e.id}/comprar"`);
    expect(r.body).toContain('name="cardNumber"');
    expect(r.body).not.toContain(SOLD_OUT);

    const full = await mkEvent({ capacity: 1 });
    expect((await buy(full.id, CARD.approvedSlow, 'par')).statusCode).toBe(303);
    const f = await get(`/eventos/${full.id}`, 'par');
    expect(f.statusCode).toBe(200);
    expect(f.body).toContain(`<p class="esgotado">${SOLD_OUT}</p>`);
    expect(f.body).not.toContain('<form method="post" action="/eventos/');
    expect(f.body).not.toContain('cardNumber');
  });

  test('rascunho, cancelado e inexistente → 404 com corpos idênticos e sem dados', async () => {
    const d = await mkEvent({ status: 'draft' });
    const c = await mkEvent({ status: 'cancelled' });
    for (const who of [undefined, 'par'] as const) {
      const rd = await get(`/eventos/${d.id}`, who);
      const rc = await get(`/eventos/${c.id}`, who);
      const rx = await get('/eventos/evt_aaaaaaaaaaaa', who);
      for (const r of [rd, rc, rx]) {
        expect(r.statusCode).toBe(404);
        expectHtml(r);
        expect(r.body).toContain(TEXT.eventNotFound);
        expect(r.body).not.toContain('cardNumber');
      }
      expect(rd.body).toBe(rx.body);
      expect(rc.body).toBe(rx.body);
      for (const s of [d.id, d.name, d.venue, c.id, c.name, c.venue]) {
        expect(rd.body + rc.body).not.toContain(s);
      }
    }
  });
});

describe('POST /eventos/:id/comprar', () => {
  test('visitante → 302 /entrar (next do Referer), mesmo com cartão inválido; sem ingresso', async () => {
    const e = await mkEvent({ capacity: 2 });
    const r = await buy(e.id, CARD.approvedFast, undefined, {
      host: 'localhost:3000', referer: `http://localhost:3000/eventos/${e.id}`,
    });
    expect(r.statusCode).toBe(302);
    expect(r.headers.location).toBe(`/entrar?next=${encodeURIComponent(`/eventos/${e.id}`)}`);
    const r2 = await buy(e.id, '123');
    expect(r2.statusCode).toBe(302);
    expect(r2.headers.location).toBe('/entrar');
    expect(await counts(e.id)).toEqual({ occupied: 0, tickets: 0, requests: 0 });
  });

  test('organizador → 403 Acesso restrito a participantes; sem ingresso', async () => {
    const e = await mkEvent({ capacity: 2 });
    const r = await buy(e.id, CARD.approvedFast, 'orgA');
    expect(r.statusCode).toBe(403);
    expect(r.body).toContain(PARTICIPANT_ONLY);
    expect(await counts(e.id)).toEqual({ occupied: 0, tickets: 0, requests: 0 });
  });

  test('cartão fora de 16 dígitos (ou ausente) → 422 com a página do evento e Cartão inválido; nada gravado', async () => {
    const e = await mkEvent({ capacity: 2 });
    for (const c of ['123', '400000000000001', '40000000000000011', '400000000000000a', '', ' 4000000000000001', '4000 0000 0000 0001', null]) {
      const r = await buy(e.id, c, 'par');
      expect(r.statusCode, String(c)).toBe(422);
      expectHtml(r);
      expect(r.body).toContain(`<h1>${e.name}</h1>`);
      expect(r.body).toContain(`<p class="erro">${TEXT.invalidCard}</p>`);
      expect(r.body).toContain('name="cardNumber"');
      if (c) expect(r.body).not.toContain(c.trim());
    }
    expect(await counts(e.id)).toEqual({ occupied: 0, tickets: 0, requests: 0 });
  });

  test('compra válida → 303 /meus-ingressos; ingresso pending web da conta com o preço vigente', async () => {
    const e = await mkEvent({ capacity: 2, priceCents: 10000 });
    const r = await buy(e.id, CARD.approvedFast, 'par');
    expect(r.statusCode).toBe(303);
    expect(r.headers.location).toBe('/meus-ingressos');
    const tk = await t.pool.query('select status, channel, user_id, buyer_email, price_cents from tickets where event_id = $1', [e.id]);
    expect(tk.rows).toEqual([{ status: 'pending', channel: 'web', user_id: ids.par, buyer_email: null, price_cents: 10000 }]);
    expect(await counts(e.id)).toEqual({ occupied: 1, tickets: 1, requests: 1 });
  });

  test('última vaga já tomada pela API → 409 com a página e Ingressos esgotados no lugar do formulário', async () => {
    const e = await mkEvent({ capacity: 1 });
    const page = await get(`/eventos/${e.id}`, 'par');
    expect(page.body).toContain('name="cardNumber"');
    const api = await purchaseTicket(
      { db: t.db, gateway: testGateway() },
      { eventId: e.id, cardNumber: CARD.approvedSlow, buyer: { channel: 'partner', email: 'api@example.com' } },
    );
    expect(api.ok).toBe(true);
    const r = await buy(e.id, CARD.approvedFast, 'par');
    expect(r.statusCode).toBe(409);
    expectHtml(r);
    expect(r.body).toContain(`<h1>${e.name}</h1>`);
    expect(r.body).toContain(`<p class="esgotado">${SOLD_OUT}</p>`);
    expect(r.body).not.toContain('cardNumber');
    expect(await counts(e.id)).toEqual({ occupied: 1, tickets: 1, requests: 1 });
  });

  test('evento rascunho, cancelado ou inexistente → 404 (cartão válido ou não); nada gravado', async () => {
    const d = await mkEvent({ status: 'draft' });
    const c = await mkEvent({ capacity: 2 });
    expect(await cancelEvent(t.db, c.id)).toBe(true);
    for (const id of [d.id, c.id, 'evt_aaaaaaaaaaaa']) {
      for (const cn of [CARD.approvedFast, '123']) {
        const r = await buy(id, cn, 'par');
        expect(r.statusCode).toBe(404);
        expect(r.body).toContain(TEXT.eventNotFound);
        expect(r.body).not.toContain(d.name);
        expect(r.body).not.toContain(c.name);
      }
    }
    expect((await counts(d.id)).tickets).toBe(0);
    expect((await counts(c.id)).tickets).toBe(0);
  });

  test('preço alterado vale para a compra seguinte; o anterior fica no ingresso já comprado', async () => {
    const e = await mkEvent({ capacity: 3, priceCents: 10000 });
    expect((await buy(e.id, CARD.approvedSlow, 'par')).statusCode).toBe(303);
    await t.pool.query('update events set price_cents = 15000 where id = $1', [e.id]);
    expect(card((await get('/')).body, e.id)).toContain('R$ 150,00');
    expect((await buy(e.id, CARD.approvedSlow, 'par')).statusCode).toBe(303);
    const r = await t.pool.query('select price_cents from tickets where event_id = $1 order by created_at, id', [e.id]);
    expect(r.rows.map((x) => x.price_cents)).toEqual([10000, 15000]);
  });
});
