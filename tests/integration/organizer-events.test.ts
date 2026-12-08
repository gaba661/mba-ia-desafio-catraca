// Área de organizador (F04) com Postgres real: serviço (dono em toda consulta, UPDATE condicional de lotação,
// publicar só de rascunho, cancelar delegando para cancelEvent, nada parte de cancelado) e páginas via inject().
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { loadEnv } from '../../src/config/env.js';
import { DASHBOARD, TEXT } from '../../src/domain/messages.js';
import { buildApp } from '../../src/http/app.js';
import { createSession, SESSION_COOKIE } from '../../src/http/session.js';
import { EVENT_FORM_TEXT } from '../../src/domain/event-rules.js';
import {
  cancelOwnEvent, createDraftEvent, findOwnEvent, listOwnEvents, publishOwnEvent, updateOwnEvent,
} from '../../src/events/organizer-events.js';
import { findPublishedEvent } from '../../src/events/public-events.js';
import { listOnSaleEvents } from '../../src/sales/availability.js';
import { checkInvariants } from '../../src/sales/invariants.js';
import { processDueGatewayRequests } from '../../src/sales/gateway-worker.js';
import { purchaseTicket } from '../../src/sales/purchase.js';
import { insertEvent, insertOrganizer, openTestDb, truncateAll } from '../helpers/db.js';
import { CARD, drainGateway, makeAllDue, testGateway } from '../helpers/sales.js';

const t = openTestDb();
const gateway = testGateway();
let orgA = '';
let orgB = '';

const form = (over: Record<string, unknown> = {}) => ({
  name: 'Show', startsAt: '2099-01-15T21:00', venue: 'Bar', capacity: '3', price: '100,00', ...over,
});

async function snap(id: string): Promise<unknown> {
  const r = await t.pool.query('select * from events where id = $1', [id]);
  return r.rows[0];
}
async function ticketStatuses(eventId: string): Promise<string[]> {
  const r = await t.pool.query('select status from tickets where event_id = $1 order by id', [eventId]);
  return r.rows.map((x) => x.status);
}
async function buy(eventId: string, card: string): Promise<string> {
  const r = await purchaseTicket({ db: t.db, gateway }, {
    eventId, cardNumber: card, buyer: { channel: 'partner', email: 'p@example.com' },
  });
  if (!r.ok) throw new Error(r.error);
  return r.ticket.id;
}

beforeAll(async () => {
  await truncateAll(t.pool);
  orgA = await insertOrganizer(t.pool);
  orgB = await insertOrganizer(t.pool);
});
afterAll(async () => {
  expect(await checkInvariants(t.db)).toEqual([]);
  await t.close();
});

describe('serviço da área de organizador', () => {
  test('criar: rascunho do dono, occupied 0, campos forjados ignorados', async () => {
    const r = await createDraftEvent(t.db, orgA, { ...form(), status: 'published', organizerId: orgB } as never);
    expect(r.ok).toBe(true);
    const id = r.ok ? r.id : '';
    expect(id).toMatch(/^evt_[a-z2-7]{12}$/);
    const e = await findOwnEvent(t.db, orgA, id);
    expect(e).toMatchObject({
      organizerId: orgA, name: 'Show', venue: 'Bar', capacity: 3, priceCents: 10000, status: 'draft', occupied: 0,
      publishedAt: null, cancelledAt: null,
    });
    expect(e!.startsAt.toISOString()).toBe('2099-01-16T00:00:00.000Z');
    expect(await findOwnEvent(t.db, orgB, id)).toBeNull();
  });

  test('criar inválido: erros e nada gravado', async () => {
    const before = (await t.pool.query('select count(*)::int as n from events')).rows[0].n;
    const r = await createDraftEvent(t.db, orgA, form({ startsAt: '2020-01-01T21:00', capacity: '0' }));
    expect(r).toEqual({ ok: false, errors: [EVENT_FORM_TEXT.startsAtPast, EVENT_FORM_TEXT.capacityInvalid] });
    expect((await t.pool.query('select count(*)::int as n from events')).rows[0].n).toBe(before);
  });

  test('lista só com os do dono, por data', async () => {
    const o = await insertOrganizer(t.pool);
    const later = await createDraftEvent(t.db, o, form({ name: 'Depois', startsAt: '2099-02-01T21:00' }));
    const sooner = await createDraftEvent(t.db, o, form({ name: 'Antes', startsAt: '2099-01-01T21:00' }));
    await createDraftEvent(t.db, orgB, form({ name: 'De B' }));
    const list = await listOwnEvents(t.db, o);
    expect(list.map((e) => e.name)).toEqual(['Antes', 'Depois']);
    expect(list.map((e) => e.id)).toEqual([sooner.ok && sooner.id, later.ok && later.id]);
  });

  test('publicar: só de rascunho; aparece na API; reenvio sem efeito', async () => {
    const r = await createDraftEvent(t.db, orgA, form({ name: 'Pub' }));
    const id = r.ok ? r.id : '';
    expect(await findPublishedEvent(t.db, id)).toBeNull();
    expect((await listOnSaleEvents(t.db)).some((e) => e.id === id)).toBe(false);
    expect(await publishOwnEvent(t.db, orgB, id)).toBe('not_found');
    expect(await publishOwnEvent(t.db, orgA, id)).toBe('published');
    const first = await snap(id);
    expect(await publishOwnEvent(t.db, orgA, id)).toBe('already');
    expect(await snap(id)).toEqual(first);
    expect((await listOnSaleEvents(t.db)).find((e) => e.id === id)).toMatchObject({ availableSeats: 3, priceCents: 10000 });
    expect(await findPublishedEvent(t.db, id)).toMatchObject({ id, availableSeats: 3, priceCents: 10000 });
  });

  test('editar válido grava tudo; data passada rejeitada, inclusive sem mudar o campo', async () => {
    const id = await insertEvent(t.pool, orgA, { status: 'draft' });
    expect(await updateOwnEvent(t.db, orgA, id, form({ name: 'Novo', capacity: '6', price: '45.50' }))).toEqual({ ok: true });
    expect(await findOwnEvent(t.db, orgA, id)).toMatchObject({ name: 'Novo', capacity: 6, priceCents: 4550 });

    const before = await snap(id);
    expect(await updateOwnEvent(t.db, orgA, id, form({ startsAt: '2020-01-01T21:00' }))).toEqual({
      ok: false, reason: 'invalid', errors: [EVENT_FORM_TEXT.startsAtPast],
    });
    expect(await snap(id)).toEqual(before);

    await t.pool.query(`update events set starts_at = now() - interval '1 day' where id = $1`, [id]);
    const passed = await findOwnEvent(t.db, orgA, id);
    const local = new Date(passed!.startsAt.getTime() - 3 * 3600_000).toISOString().slice(0, 16);
    const r = await updateOwnEvent(t.db, orgA, id, form({ name: 'Outro', startsAt: local }));
    expect(r).toMatchObject({ ok: false, reason: 'invalid' });
  });

  test('reduzir abaixo das ocupadas (pendente + confirmado) é rejeitado inteiro; até as ocupadas e aumentar, aceitos', async () => {
    const id = await insertEvent(t.pool, orgA, { capacity: 3 });
    await buy(id, CARD.approvedSlow); // fica pendente
    const tb = await buy(id, CARD.approvedFast);
    await t.pool.query(`update gateway_requests set respond_at = now() - interval '1 second' where ticket_id = $1`, [tb]);
    await processDueGatewayRequests(t.db);
    expect(await ticketStatuses(id)).toContain('confirmed');
    expect(await ticketStatuses(id)).toContain('pending');

    const before = await snap(id);
    expect(await updateOwnEvent(t.db, orgA, id, form({ name: 'Mudou', capacity: '1' }))).toEqual({
      ok: false, reason: 'capacity_below_occupied',
    });
    expect(await snap(id)).toEqual(before);

    expect(await updateOwnEvent(t.db, orgA, id, form({ capacity: '2' }))).toEqual({ ok: true });
    expect(await updateOwnEvent(t.db, orgA, id, form({ capacity: '4' }))).toEqual({ ok: true });
    expect(await findOwnEvent(t.db, orgA, id)).toMatchObject({ capacity: 4, occupied: 2 });
    await makeAllDue(t.pool);
    await drainGateway(t.db, t.pool);
  });

  test('cancelar: delega para cancelEvent (confirmado → refunded, pendente → cancelled); rascunho recusado', async () => {
    const draft = await insertEvent(t.pool, orgA, { status: 'draft' });
    const before = await snap(draft);
    expect(await cancelOwnEvent(t.db, orgA, draft)).toBe('draft');
    expect(await snap(draft)).toEqual(before);

    const id = await insertEvent(t.pool, orgA, { capacity: 3 });
    await buy(id, CARD.approvedFast);
    await makeAllDue(t.pool);
    await drainGateway(t.db, t.pool);
    await buy(id, CARD.approvedSlow);
    expect(await cancelOwnEvent(t.db, orgB, id)).toBe('not_found');
    expect(await cancelOwnEvent(t.db, orgA, id)).toBe('cancelled');
    expect((await ticketStatuses(id)).sort()).toEqual(['cancelled', 'refunded']);
    expect(await findOwnEvent(t.db, orgA, id)).toMatchObject({ status: 'cancelled', occupied: 0 });
    const cancelled = await snap(id);
    expect(await cancelOwnEvent(t.db, orgA, id)).toBe('already');
    expect(await snap(id)).toEqual(cancelled);
    await makeAllDue(t.pool);
    await drainGateway(t.db, t.pool);
    expect((await ticketStatuses(id)).sort()).toEqual(['cancelled', 'refunded']);
  });

  test('nada parte de cancelado: editar e publicar sem efeito', async () => {
    const id = await insertEvent(t.pool, orgA, { status: 'cancelled' });
    const before = await snap(id);
    expect(await updateOwnEvent(t.db, orgA, id, form())).toEqual({ ok: false, reason: 'cancelled' });
    expect(await updateOwnEvent(t.db, orgA, id, form({ capacity: '0' }))).toEqual({ ok: false, reason: 'cancelled' });
    expect(await publishOwnEvent(t.db, orgA, id)).toBe('cancelled');
    expect(await snap(id)).toEqual(before);
  });

  test('outro dono: tudo "não encontrado" e banco intacto, mesmo com corpo inválido', async () => {
    const id = await insertEvent(t.pool, orgA, { status: 'draft' });
    const before = await snap(id);
    expect(await findOwnEvent(t.db, orgB, id)).toBeNull();
    expect(await updateOwnEvent(t.db, orgB, id, form())).toEqual({ ok: false, reason: 'not_found' });
    expect(await updateOwnEvent(t.db, orgB, id, form({ capacity: '0' }))).toEqual({ ok: false, reason: 'not_found' });
    expect(await publishOwnEvent(t.db, orgB, id)).toBe('not_found');
    expect(await cancelOwnEvent(t.db, orgB, id)).toBe('not_found');
    expect(await snap(id)).toEqual(before);
  });
});

// ---------------------------------------------------------------------------------------------------------
// HTTP (inject): páginas e POST da área de organizador.

describe('páginas da área de organizador', () => {
  let app: FastifyInstance;
  let tkA = '';
  let tkB = '';
  let tkP = '';
  const env = loadEnv();

  beforeAll(async () => {
    app = await buildApp({ db: t.db, env });
    tkA = await createSession(t.db, orgA);
    tkB = await createSession(t.db, orgB);
    await t.pool.query(
      `insert into users (id, name, email, password_hash, role) values ('usr_participant1', 'Part', 'p1@test.test', 'x', 'participant')`,
    );
    tkP = await createSession(t.db, 'usr_participant1');
  });
  afterAll(() => app.close());

  const get = (url: string, tk?: string) =>
    app.inject({ method: 'GET', url, cookies: tk ? { [SESSION_COOKIE]: tk } : {} });
  const post = (url: string, tk: string | undefined, body?: Record<string, string>) =>
    app.inject({
      method: 'POST', url, cookies: tk ? { [SESSION_COOKIE]: tk } : {},
      ...(body ? { payload: new URLSearchParams(body).toString(), headers: { 'content-type': 'application/x-www-form-urlencoded' } } : {}),
    });
  const formBody = (over: Record<string, string> = {}) => ({
    name: 'Show HTTP', startsAt: '2099-01-15T21:00', venue: 'Bar HTTP', capacity: '4', price: '100,00', ...over,
  });
  const count = (body: string, s: string) => body.split(s).length - 1;

  async function createViaHttp(tk: string, over: Record<string, string> = {}): Promise<string> {
    const r = await post('/organizador/eventos/novo', tk, formBody(over));
    expect(r.statusCode).toBe(303);
    const m = /^\/organizador\/eventos\/(evt_[a-z2-7]{12})$/.exec(String(r.headers.location));
    expect(m).not.toBeNull();
    return m![1]!;
  }

  test('GET novo: formulário com os cinco campos', async () => {
    const r = await get('/organizador/eventos/novo', tkA);
    expect(r.statusCode).toBe(200);
    expect(r.headers['cache-control']).toBe('no-store');
    expect(r.body).toContain('action="/organizador/eventos/novo"');
    for (const n of ['name', 'startsAt', 'venue', 'capacity', 'price']) expect(r.body).toContain(`name="${n}"`);
    expect(r.body).toContain('type="datetime-local"');
  });

  test('POST novo: 303 para a gestão, rascunho do dono; campos forjados ignorados', async () => {
    const id = await createViaHttp(tkA, { status: 'published', organizerId: orgB, organizer_id: orgB });
    const row = (await t.pool.query('select organizer_id, status, price_cents from events where id = $1', [id])).rows[0];
    expect(row).toEqual({ organizer_id: orgA, status: 'draft', price_cents: 10000 });
  });

  test('POST novo inválido: 422 com mensagens e valores como digitados, nada gravado', async () => {
    const before = (await t.pool.query('select count(*)::int as n from events')).rows[0].n;
    const r = await post('/organizador/eventos/novo', tkA, formBody({ name: '   ', capacity: '1.5', price: '10,999', startsAt: 'amanhã' }));
    expect(r.statusCode).toBe(422);
    expect(r.body).toContain(`<p class="erro">${EVENT_FORM_TEXT.nameRequired}</p>`);
    expect(r.body).toContain(`<p class="erro">${EVENT_FORM_TEXT.capacityInvalid}</p>`);
    expect(r.body).toContain('name="name" value="   "');
    expect(r.body).toContain('name="capacity" min="1" step="1" value="1.5"');
    expect(r.body).toContain('name="price" inputmode="decimal" value="10,999"');
    expect(r.body).toContain('value="amanhã"');
    expect((await t.pool.query('select count(*)::int as n from events')).rows[0].n).toBe(before);
  });

  test('lista: só os eventos do dono, com link, data, local e status', async () => {
    const o = await insertOrganizer(t.pool);
    const tk = await createSession(t.db, o);
    expect((await get('/organizador', tk)).body).toContain('Nenhum evento por aqui ainda.');
    const mine = await createViaHttp(tk, { name: 'Meu <evento>', startsAt: '2099-03-01T20:30' });
    const other = await createViaHttp(tkB, { name: 'De B na lista' });
    const r = await get('/organizador', tk);
    expect(r.statusCode).toBe(200);
    expect(r.body).toContain(`href="/organizador/eventos/${mine}"`);
    expect(r.body).toContain('Meu &lt;evento&gt;');
    expect(r.body).toContain('01/03/2099 20:30');
    expect(r.body).toContain('rascunho');
    expect(r.body).toContain('href="/organizador/eventos/novo"');
    expect(r.body).not.toContain(other);
    expect(r.body).not.toContain('De B na lista');
    expect(r.body).not.toContain('Nenhum evento por aqui ainda.');
  });

  test('gestão de rascunho: cabeçalho, painel (seis rótulos uma vez), edição preenchida e publicar', async () => {
    const id = await createViaHttp(tkA, { name: 'Gestão D', price: '150', capacity: '7' });
    const r = await get(`/organizador/eventos/${id}`, tkA);
    expect(r.statusCode).toBe(200);
    expect(r.headers['cache-control']).toBe('no-store');
    expect(r.body).toContain('<h1>Gestão D</h1>');
    expect(r.body).toContain('15/01/2099 21:00');
    expect(r.body).toContain('R$ 150,00');
    for (const label of Object.values(DASHBOARD)) expect(count(r.body, `<dt>${label}</dt>`)).toBe(1);
    for (const label of Object.values(DASHBOARD)) expect(count(r.body, label)).toBe(1);
    expect(r.body).toContain('<dt>Vagas disponíveis</dt><dd>7</dd>');
    expect(r.body).toContain('<dt>Receita</dt><dd>R$ 0,00</dd>');
    expect(r.body).toContain(`action="/organizador/eventos/${id}/editar"`);
    expect(r.body).toContain('name="price" inputmode="decimal" value="150,00"');
    expect(r.body).toContain('value="2099-01-15T21:00"');
    expect(r.body).toContain(`action="/organizador/eventos/${id}/publicar"`);
    expect(r.body).not.toContain(`action="/organizador/eventos/${id}/cancelar"`);
    expect(r.body).not.toContain('Evento cancelado');
    expect(r.body).not.toContain('Ingressos esgotados');
  });

  test('publicar: 303, vendável na API, reenvio sem efeito; gestão troca publicar por cancelar', async () => {
    const id = await createViaHttp(tkA, { name: 'Pub HTTP' });
    expect((await app.inject({ method: 'POST', url: `/organizador/eventos/${id}/publicar`, cookies: { [SESSION_COOKIE]: tkA } })).statusCode).toBe(303);
    const first = await snap(id);
    expect((await post(`/organizador/eventos/${id}/publicar`, tkA, {})).statusCode).toBe(303);
    expect(await snap(id)).toEqual(first);
    expect((await listOnSaleEvents(t.db)).find((e) => e.id === id)).toMatchObject({ availableSeats: 4, priceCents: 10000 });
    const r = await get(`/organizador/eventos/${id}`, tkA);
    expect(r.body).toContain(`action="/organizador/eventos/${id}/cancelar"`);
    expect(r.body).not.toContain(`action="/organizador/eventos/${id}/publicar"`);
    expect(r.body).toContain('publicado');
  });

  test('editar: válido 303; data passada 422 com valores; abaixo das ocupadas 409 sem gravar', async () => {
    const id = await createViaHttp(tkA, { name: 'Edit HTTP', capacity: '3' });
    const ok = await post(`/organizador/eventos/${id}/editar`, tkA, formBody({ name: 'Editado', capacity: '5', price: '45.50' }));
    expect(ok.statusCode).toBe(303);
    expect(await findOwnEvent(t.db, orgA, id)).toMatchObject({ name: 'Editado', capacity: 5, priceCents: 4550 });

    const before = await snap(id);
    const past = await post(`/organizador/eventos/${id}/editar`, tkA, formBody({ name: 'Passado', startsAt: '2020-01-01T21:00' }));
    expect(past.statusCode).toBe(422);
    expect(past.body).toContain(EVENT_FORM_TEXT.startsAtPast);
    expect(past.body).toContain('value="2020-01-01T21:00"');
    expect(past.body).toContain('value="Passado"');
    expect(await snap(id)).toEqual(before);

    await publishOwnEvent(t.db, orgA, id);
    await buy(id, CARD.approvedSlow);
    await buy(id, CARD.approvedSlow);
    const before2 = await snap(id);
    const low = await post(`/organizador/eventos/${id}/editar`, tkA, formBody({ name: 'Mudou', capacity: '1' }));
    expect(low.statusCode).toBe(409);
    expect(low.body).toContain(TEXT.capacityBelowOccupied);
    expect(low.body).toContain('value="Mudou"');
    expect(low.body).toContain('min="1" step="1" value="1"');
    expect(await snap(id)).toEqual(before2);
    expect(low.body).toContain('<dt>Pendentes</dt><dd>2</dd>');

    expect((await post(`/organizador/eventos/${id}/editar`, tkA, formBody({ capacity: '2' }))).statusCode).toBe(303);
    await cancelOwnEvent(t.db, orgA, id);
  });

  test('cancelar pela gestão: 303; página de cancelado sem formulários, com painel; POST direto sem efeito', async () => {
    const id = await insertEvent(t.pool, orgA, { capacity: 3, priceCents: 2000 });
    await buy(id, CARD.approvedFast);
    await makeAllDue(t.pool);
    await drainGateway(t.db, t.pool);
    await buy(id, CARD.approvedSlow);
    const draft = await insertEvent(t.pool, orgA, { status: 'draft' });
    const dBefore = await snap(draft);
    const dr = await post(`/organizador/eventos/${draft}/cancelar`, tkA, {});
    expect(dr.statusCode).toBe(409);
    expect(dr.body).toContain(EVENT_FORM_TEXT.draftNoCancel);
    expect(await snap(draft)).toEqual(dBefore);

    expect((await post(`/organizador/eventos/${id}/cancelar`, tkA)).statusCode).toBe(303);
    expect((await ticketStatuses(id)).sort()).toEqual(['cancelled', 'refunded']);
    const page = await get(`/organizador/eventos/${id}`, tkA);
    expect(page.statusCode).toBe(200);
    expect(page.body).toContain(EVENT_FORM_TEXT.cancelledNoEdit);
    for (const a of ['editar', 'publicar', 'cancelar']) expect(page.body).not.toContain(`action="/organizador/eventos/${id}/${a}"`);
    for (const n of ['startsAt', 'capacity', 'price']) expect(page.body).not.toContain(`name="${n}"`);
    expect(page.body).toContain('<dt>Vagas disponíveis</dt><dd>0</dd>');
    expect(page.body).toContain('<dt>Estornados</dt><dd>1</dd>');
    expect(page.body).toContain('<dt>Receita</dt><dd>R$ 0,00</dd>');
    expect(page.body).not.toContain('Evento cancelado');

    const before = await snap(id);
    const tickets = await ticketStatuses(id);
    for (const r of [
      await post(`/organizador/eventos/${id}/editar`, tkA, formBody({ capacity: '10' })),
      await post(`/organizador/eventos/${id}/publicar`, tkA),
      await post(`/organizador/eventos/${id}/cancelar`, tkA),
    ]) expect(r.statusCode).toBeLessThan(500);
    expect(await snap(id)).toEqual(before);
    expect(await ticketStatuses(id)).toEqual(tickets);
    await makeAllDue(t.pool);
    await drainGateway(t.db, t.pool);
  });

  test('evento de outro: GET e os três POST (corpo válido e inválido) iguais ao do id inexistente; banco intacto', async () => {
    const draft = await insertEvent(t.pool, orgA, { status: 'draft' });
    const pub = await insertEvent(t.pool, orgA, { priceCents: 12345 });
    const before = [await snap(draft), await snap(pub)];
    const missing = 'evt_aaaaaaaaaaaa';
    const reqs: [string, string, Record<string, string> | undefined][] = [
      ['GET', '', undefined],
      ['POST', '/editar', formBody()],
      ['POST', '/editar', formBody({ capacity: '0', price: '0' })],
      ['POST', '/publicar', undefined],
      ['POST', '/cancelar', undefined],
    ];
    for (const target of [draft, pub]) {
      for (const [method, suffix, body] of reqs) {
        const run = (id: string) => method === 'GET'
          ? get(`/organizador/eventos/${id}`, tkB)
          : post(`/organizador/eventos/${id}${suffix}`, tkB, body);
        const theirs = await run(target);
        const none = await run(missing);
        expect(theirs.statusCode).toBe(404);
        expect(none.statusCode).toBe(404);
        expect(theirs.body).toBe(none.body);
        expect(theirs.body).toContain(`<h1>${TEXT.eventNotFound}</h1>`);
        expect(theirs.body).not.toContain(target);
        expect(theirs.body).not.toContain('123,45');
        expect(theirs.body).not.toContain('Confirmados');
      }
    }
    const weird = await get('/organizador/eventos/nao-existe', tkB);
    expect(weird.statusCode).toBe(404);
    expect(weird.body).toBe((await get(`/organizador/eventos/${missing}`, tkB)).body);
    expect([await snap(draft), await snap(pub)]).toEqual(before);
  });

  test('participante → 403 e visitante → 302 /entrar em GET e POST, nada gravado', async () => {
    const id = await insertEvent(t.pool, orgA, { status: 'draft' });
    const before = await snap(id);
    const count0 = (await t.pool.query('select count(*)::int as n from events')).rows[0].n;
    const routes: [string, string][] = [
      ['GET', '/organizador/eventos/novo'], ['POST', '/organizador/eventos/novo'], ['GET', `/organizador/eventos/${id}`],
      ['POST', `/organizador/eventos/${id}/editar`], ['POST', `/organizador/eventos/${id}/publicar`],
      ['POST', `/organizador/eventos/${id}/cancelar`],
    ];
    for (const [method, url] of routes) {
      const p = method === 'GET' ? await get(url, tkP) : await post(url, tkP, formBody());
      expect(p.statusCode).toBe(403);
      expect(p.body).toContain(TEXT.organizerOnly);
      expect(p.body).not.toContain('Evento teste');
      const v = method === 'GET' ? await get(url) : await post(url, undefined, formBody());
      expect(v.statusCode).toBe(302);
      expect(String(v.headers.location)).toMatch(/^\/entrar/);
    }
    expect(await snap(id)).toEqual(before);
    expect((await t.pool.query('select count(*)::int as n from events')).rows[0].n).toBe(count0);
  });
});
