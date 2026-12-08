// Check-in (F06, R10) com Postgres real: serviço checkInByCode (dono, trava, ordem das cinco decisões,
// normalização, entradas estranhas, marcação única) e rota POST /organizador/eventos/:id/checkin via inject().
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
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
