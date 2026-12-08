// Check-in (F06, R10) com Postgres real: serviço checkInByCode (dono, trava, ordem das cinco decisões,
// normalização, entradas estranhas, marcação única) e rota POST /organizador/eventos/:id/checkin via inject().
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { loadEnv } from '../../src/config/env.js';
import { runSeed, SEED_PARTNER_KEY } from '../../src/db/seed.js';
import { CHECKIN, DASHBOARD, TEXT } from '../../src/domain/messages.js';
import { buildApp } from '../../src/http/app.js';
import { createSession, SESSION_COOKIE } from '../../src/http/session.js';
import { checkInByCode } from '../../src/events/checkin.js';
import { cancelOwnEvent } from '../../src/events/organizer-events.js';
import { processDueGatewayRequests } from '../../src/sales/gateway-worker.js';
import { checkInvariants } from '../../src/sales/invariants.js';
import { purchaseTicket } from '../../src/sales/purchase.js';
import { insertEvent, insertOrganizer, openTestDb, truncateAll } from '../helpers/db.js';
import { CARD, testGateway } from '../helpers/sales.js';

const t = openTestDb();
// Escala 1: nenhum pedido vence sozinho durante o teste; settle() antecipa só o ingresso pedido.
const gateway = testGateway(1);
let orgA = '';
let orgB = '';

beforeAll(async () => {
  await truncateAll(t.pool);
  orgA = await insertOrganizer(t.pool);
  orgB = await insertOrganizer(t.pool);
});
afterAll(async () => {
  expect(await checkInvariants(t.db)).toEqual([]);
  await t.close();
});

type Tk = { id: string; code: string };

async function buy(eventId: string, card: string): Promise<Tk> {
  const r = await purchaseTicket({ db: t.db, gateway }, {
    eventId, cardNumber: card, buyer: { channel: 'partner', email: 'p@example.com' },
  });
  if (!r.ok) throw new Error(r.error);
  return { id: r.ticket.id, code: r.ticket.code };
}

/** Entrega já a resposta do gateway deste ingresso (os outros continuam agendados). */
async function settle(tk: Tk): Promise<void> {
  await t.pool.query(
    `update gateway_requests set respond_at = now() - interval '1 millisecond' where ticket_id = $1 and status = 'scheduled'`,
    [tk.id],
  );
  await processDueGatewayRequests(t.db);
}

async function confirmed(eventId: string): Promise<Tk> {
  const tk = await buy(eventId, CARD.approvedFast);
  await settle(tk);
  return tk;
}

async function row(id: string): Promise<{ status: string; checked_in_at: Date | null }> {
  return (await t.pool.query('select status, checked_in_at from tickets where id = $1', [id])).rows[0];
}

/** Retrato do check-in de todos os ingressos dos eventos dados. */
async function snap(...eventIds: string[]): Promise<unknown[]> {
  return (await t.pool.query(
    'select id, checked_in_at from tickets where event_id = any($1) order by id', [eventIds],
  )).rows;
}

/** Estado que só o cancelamento produz, montado por SQL com o evento publicado (mantém I1). */
async function forceStatus(tk: Tk, eventId: string, status: 'refunded' | 'cancelled'): Promise<void> {
  await t.pool.query(`update tickets set status = $2, updated_at = now() where id = $1`, [tk.id, status]);
  await t.pool.query('update events set occupied = occupied - 1 where id = $1', [eventId]);
}

describe('checkInByCode', () => {
  test('evento inexistente ou de outro organizador: not_found, nada gravado', async () => {
    const e = await insertEvent(t.pool, orgA);
    const tk = await confirmed(e);
    expect(await checkInByCode(t.db, orgB, e, tk.code)).toBe('not_found');
    expect(await checkInByCode(t.db, orgA, 'evt_aaaaaaaaaaaa', tk.code)).toBe('not_found');
    expect((await row(tk.id)).checked_in_at).toBeNull();
  });

  test('confirmado sem check-in: allowed e grava checked_in_at uma vez; depois already_used sem regravar', async () => {
    const e = await insertEvent(t.pool, orgA);
    const tk = await confirmed(e);
    const other = await confirmed(e);
    expect(await checkInByCode(t.db, orgA, e, tk.code)).toBe('allowed');
    const first = (await row(tk.id)).checked_in_at;
    expect(first).not.toBeNull();
    expect((await row(other.id)).checked_in_at).toBeNull();
    expect(await checkInByCode(t.db, orgA, e, tk.code)).toBe('already_used');
    expect(await checkInByCode(t.db, orgA, e, tk.code)).toBe('already_used');
    expect((await row(tk.id)).checked_in_at).toEqual(first);
    expect((await row(tk.id)).status).toBe('confirmed');
  });

  test('normalização: minúsculas com espaços e tab', async () => {
    const e = await insertEvent(t.pool, orgA);
    const tk = await confirmed(e);
    expect(await checkInByCode(t.db, orgA, e, `  ${tk.code.toLowerCase()}\t`)).toBe('allowed');
    expect(await checkInByCode(t.db, orgA, e, ` ${tk.code.toLowerCase()}`)).toBe('already_used');
  });

  test('pendente, recusado, estornado e cancelado em evento publicado: not_confirmed, nada marcado (3 antes do 4)', async () => {
    const e = await insertEvent(t.pool, orgA, { capacity: 6 });
    const pending = await buy(e, CARD.approvedSlow);
    const declined = await buy(e, CARD.declinedFast);
    await settle(declined);
    const refunded = await confirmed(e);
    const cancelled = await confirmed(e);
    const refundedUsed = await confirmed(e);
    expect(await checkInByCode(t.db, orgA, e, refundedUsed.code)).toBe('allowed');
    await forceStatus(refunded, e, 'refunded');
    await forceStatus(cancelled, e, 'cancelled');
    await forceStatus(refundedUsed, e, 'refunded');
    expect((await row(pending.id)).status).toBe('pending');
    expect((await row(declined.id)).status).toBe('declined');
    const before = await snap(e);
    for (const tk of [pending, declined, refunded, cancelled, refundedUsed]) {
      expect(await checkInByCode(t.db, orgA, e, tk.code)).toBe('not_confirmed');
    }
    expect(await snap(e)).toEqual(before);
  });

  test('código inexistente, de outro evento (de A e de B) e entradas estranhas: invalid, nada marcado', async () => {
    const x = await insertEvent(t.pool, orgA);
    const y = await insertEvent(t.pool, orgA);
    const z = await insertEvent(t.pool, orgB);
    const tx = await confirmed(x);
    const ty = await confirmed(y);
    const tz = await confirmed(z);
    const before = await snap(x, y, z);
    const inputs: unknown[] = [
      'ZZZZZZZZ', ty.code, tz.code, '', '   ', "' OR '1'='1", 'A'.repeat(300), `-${tx.code}`, tx.id,
      undefined, null, 42, ['x'], { code: tx.code },
    ];
    for (const input of inputs) expect(await checkInByCode(t.db, orgA, x, input)).toBe('invalid');
    expect(await snap(x, y, z)).toEqual(before);
    expect(await checkInByCode(t.db, orgA, y, ty.code)).toBe('allowed');
    expect(await checkInByCode(t.db, orgB, z, tz.code)).toBe('allowed');
    expect(await checkInByCode(t.db, orgA, x, tx.code)).toBe('allowed');
  });

  test('evento cancelado: event_cancelled para todo ingresso do evento; invalid para os outros (1 antes do 2)', async () => {
    const v = await insertEvent(t.pool, orgA, { capacity: 6 });
    const w = await insertEvent(t.pool, orgA);
    const used = await confirmed(v);
    const plain = await confirmed(v);
    const declined = await buy(v, CARD.declinedFast);
    await settle(declined);
    const pending = await buy(v, CARD.approvedSlow);
    const tw = await confirmed(w);
    expect(await checkInByCode(t.db, orgA, v, used.code)).toBe('allowed');
    expect(await cancelOwnEvent(t.db, orgA, v)).toBe('cancelled');
    expect((await row(used.id)).status).toBe('refunded');
    expect((await row(plain.id)).status).toBe('refunded');
    expect((await row(pending.id)).status).toBe('cancelled');
    const before = await snap(v, w);
    for (const tk of [used, plain, declined, pending]) {
      expect(await checkInByCode(t.db, orgA, v, tk.code)).toBe('event_cancelled');
    }
    expect(await checkInByCode(t.db, orgA, v, plain.code.toLowerCase())).toBe('event_cancelled');
    for (const input of ['ZZZZZZZZ', tw.code, '']) {
      expect(await checkInByCode(t.db, orgA, v, input)).toBe('invalid');
    }
    expect(await snap(v, w)).toEqual(before);
    expect((await row(used.id)).checked_in_at).not.toBeNull(); // estorno mantém o registro (I6)
    expect(await checkInByCode(t.db, orgA, w, tw.code)).toBe('allowed');
  });

  test('rascunho: todo código é invalid', async () => {
    const d = await insertEvent(t.pool, orgA, { status: 'draft' });
    const e = await insertEvent(t.pool, orgA);
    const tk = await confirmed(e);
    expect(await checkInByCode(t.db, orgA, d, tk.code)).toBe('invalid');
    expect(await checkInByCode(t.db, orgA, d, 'ZZZZZZZZ')).toBe('invalid');
  });
});

// ---------------------------------------------------------------------------------------------------------
// HTTP (inject): seção na página de gestão e POST /organizador/eventos/:id/checkin.

describe('rota de check-in', () => {
  let app: FastifyInstance;
  let tkA = '';
  let tkB = '';
  let tkP = '';
  const env = loadEnv();
  const FIVE = Object.values(CHECKIN);

  beforeAll(async () => {
    await runSeed(t.db, env);
    app = await buildApp({ db: t.db, env });
    tkA = await createSession(t.db, orgA);
    tkB = await createSession(t.db, orgB);
    await t.pool.query(
      `insert into users (id, name, email, password_hash, role) values ('usr_chkpart0001', 'Part', 'chkp@test.test', 'x', 'participant')`,
    );
    tkP = await createSession(t.db, 'usr_chkpart0001');
  });
  afterAll(() => app.close());

  const get = (url: string, tk?: string) =>
    app.inject({ method: 'GET', url, cookies: tk ? { [SESSION_COOKIE]: tk } : {} });
  const checkin = (eventId: string, tk: string | undefined, code: string | null) =>
    app.inject({
      method: 'POST', url: `/organizador/eventos/${eventId}/checkin`, cookies: tk ? { [SESSION_COOKIE]: tk } : {},
      payload: code === null ? '' : new URLSearchParams({ code }).toString(),
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
    });
  const count = (body: string, s: string) => body.split(s).length - 1;
  const result = (body: string) => /<p class="checkin-resultado" role="status">([^<]*)<\/p>/.exec(body)?.[1];
  /** Valor de um rótulo do painel (<dt>rótulo</dt><dd>valor</dd>). */
  const panel = (body: string, label: string) => new RegExp(`<dt>${label}</dt><dd>([^<]*)</dd>`).exec(body)?.[1];
  const hasForm = (body: string, id: string) =>
    body.includes(`action="/organizador/eventos/${id}/checkin"`) && body.includes('name="code"');

  test('GET em rascunho, publicado e cancelado: formulário presente, nenhum dos cinco textos', async () => {
    for (const status of ['draft', 'published', 'cancelled'] as const) {
      const id = await insertEvent(t.pool, orgA, { status });
      const r = await get(`/organizador/eventos/${id}`, tkA);
      expect(r.statusCode).toBe(200);
      expect(hasForm(r.body, id)).toBe(true);
      for (const m of FIVE) expect(r.body).not.toContain(m);
      expect(count(r.body, `<dt>${DASHBOARD.checkIns}</dt>`)).toBe(1);
    }
  });

  test('Entrada liberada: 200, página de gestão com a mensagem, painel Check-ins +1, API checkedIn true', async () => {
    const e = await insertEvent(t.pool, orgA, { capacity: 3, priceCents: 1000 });
    const k1 = await confirmed(e);
    const k2 = await confirmed(e);
    const page0 = await get(`/organizador/eventos/${e}`, tkA);
    expect(panel(page0.body, DASHBOARD.checkIns)).toBe('0');
    expect(panel(page0.body, DASHBOARD.confirmed)).toBe('2');

    const r = await checkin(e, tkA, k1.code);
    expect(r.statusCode).toBe(200);
    expect(r.headers['cache-control']).toBe('no-store');
    expect(result(r.body)).toBe(CHECKIN.allowed);
    for (const m of FIVE) expect(count(r.body, m)).toBe(m === CHECKIN.allowed ? 1 : 0);
    expect(hasForm(r.body, e)).toBe(true);
    expect(r.body).not.toContain(`value="${k1.code}"`);
    expect(panel(r.body, DASHBOARD.checkIns)).toBe('1');
    expect(panel(r.body, DASHBOARD.confirmed)).toBe('2');

    const again = await get(`/organizador/eventos/${e}`, tkA);
    for (const m of FIVE) expect(again.body).not.toContain(m);
    expect(panel(again.body, DASHBOARD.checkIns)).toBe('1');

    const api = await app.inject({ method: 'GET', url: `/api/partner/tickets/${k1.id}`, headers: { 'x-api-key': SEED_PARTNER_KEY.key } });
    expect(api.statusCode).toBe(200);
    expect(api.json()).toMatchObject({ ticketId: k1.id, status: 'confirmed', checkedIn: true });
    const api2 = await app.inject({ method: 'GET', url: `/api/partner/tickets/${k2.id}`, headers: { 'x-api-key': SEED_PARTNER_KEY.key } });
    expect(api2.json()).toMatchObject({ checkedIn: false });

    expect(result((await checkin(e, tkA, k1.code)).body)).toBe(CHECKIN.alreadyUsed);
  });

  test('cada uma das cinco mensagens pela rota, exatamente uma vez, sem 5xx', async () => {
    const e = await insertEvent(t.pool, orgA, { capacity: 4 });
    const other = await insertEvent(t.pool, orgB);
    const ok = await confirmed(e);
    const pending = await buy(e, CARD.approvedSlow);
    const foreign = await confirmed(other);
    const cases: [string | null, string][] = [
      [ok.code, CHECKIN.allowed], [ok.code, CHECKIN.alreadyUsed], [pending.code, CHECKIN.notConfirmed],
      ['ZZZZZZZZ', CHECKIN.invalid], [foreign.code, CHECKIN.invalid], ['', CHECKIN.invalid], ['   ', CHECKIN.invalid],
      ["' OR '1'='1", CHECKIN.invalid], ['A'.repeat(300), CHECKIN.invalid], [ok.id, CHECKIN.invalid], [null, CHECKIN.invalid],
    ];
    for (const [code, msg] of cases) {
      const r = await checkin(e, tkA, code);
      expect(r.statusCode).toBe(200);
      expect(result(r.body)).toBe(msg);
      for (const m of FIVE) expect(count(r.body, m)).toBe(m === msg ? 1 : 0);
    }
    const dup = await app.inject({
      method: 'POST', url: `/organizador/eventos/${e}/checkin`, cookies: { [SESSION_COOKIE]: tkA },
      payload: `code=${foreign.code}&code=${foreign.code}`, headers: { 'content-type': 'application/x-www-form-urlencoded' },
    });
    expect(dup.statusCode).toBe(200);
    expect(result(dup.body)).toBe(CHECKIN.invalid);
    expect((await row(foreign.id)).checked_in_at).toBeNull();
  });

  test('evento cancelado pela F04: formulário segue, Evento cancelado para ingressos do evento, inválido para os outros', async () => {
    const v = await insertEvent(t.pool, orgA, { capacity: 3 });
    const tv = await confirmed(v);
    const tw = await confirmed(await insertEvent(t.pool, orgA));
    expect(await cancelOwnEvent(t.db, orgA, v)).toBe('cancelled');
    const page = await get(`/organizador/eventos/${v}`, tkA);
    expect(hasForm(page.body, v)).toBe(true);
    for (const m of FIVE) expect(page.body).not.toContain(m);
    expect(result((await checkin(v, tkA, tv.code)).body)).toBe(CHECKIN.eventCancelled);
    expect(result((await checkin(v, tkA, tw.code)).body)).toBe(CHECKIN.invalid);
    expect(result((await checkin(v, tkA, 'ZZZZZZZZ')).body)).toBe(CHECKIN.invalid);
    expect((await row(tv.id)).checked_in_at).toBeNull();
  });

  test('B no evento de A: corpo idêntico ao do id inexistente, nada gravado; B opera o próprio evento', async () => {
    const g = await insertEvent(t.pool, orgA);
    const h = await insertEvent(t.pool, orgB);
    const tg = await confirmed(g);
    const r = await checkin(g, tkB, tg.code);
    const missing = await checkin('evt_aaaaaaaaaaaa', tkB, tg.code);
    expect(r.statusCode).toBe(404);
    expect(r.body).toBe(missing.body);
    expect(r.body).toContain(TEXT.eventNotFound);
    for (const m of FIVE) expect(r.body).not.toContain(m);
    expect(r.body).not.toContain(tg.code);
    expect((await row(tg.id)).checked_in_at).toBeNull();
    expect(result((await checkin(h, tkB, tg.code)).body)).toBe(CHECKIN.invalid);
    expect((await row(tg.id)).checked_in_at).toBeNull();
    expect(result((await checkin(g, tkA, tg.code)).body)).toBe(CHECKIN.allowed);
  });

  test('participante → 403, visitante → 302 /entrar; nada gravado', async () => {
    const g = await insertEvent(t.pool, orgA);
    const tg = await confirmed(g);
    const p = await checkin(g, tkP, tg.code);
    expect(p.statusCode).toBe(403);
    expect(p.body).toContain(TEXT.organizerOnly);
    for (const m of FIVE) expect(p.body).not.toContain(m);
    const v = await checkin(g, undefined, tg.code);
    expect(v.statusCode).toBe(302);
    expect(String(v.headers.location)).toMatch(/^\/entrar/);
    expect((await row(tg.id)).checked_in_at).toBeNull();
  });
});
