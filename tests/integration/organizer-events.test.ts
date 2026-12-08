// Área de organizador (F04) com Postgres real: serviço (dono em toda consulta, UPDATE condicional de lotação,
// publicar só de rascunho, cancelar delegando para cancelEvent, nada parte de cancelado).
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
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
