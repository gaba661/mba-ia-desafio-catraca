// Área de organizador (F04): consultas e comandos sobre os próprios eventos. Toda consulta leva
// organizer_id (R13, invariante I4): evento de outro e inexistente caem no mesmo "não encontrado".
// Nenhuma transição parte de 'cancelled' (I5).
import { and, asc, eq, inArray, lte, sql } from 'drizzle-orm';
import type { Db } from '../db/client.js';
import { events } from '../db/schema.js';
import { validateEventForm, type EventFormInput, type EventStatus } from '../domain/event-rules.js';
import { newId } from '../domain/ids.js';
import { cancelEvent } from '../sales/cancel.js';

export type OwnEvent = {
  id: string; organizerId: string; name: string; venue: string; startsAt: Date; capacity: number;
  occupied: number; priceCents: number; status: EventStatus; publishedAt: Date | null; cancelledAt: Date | null;
};

const ownEventColumns = {
  id: events.id, organizerId: events.organizerId, name: events.name, venue: events.venue,
  startsAt: events.startsAt, capacity: events.capacity, occupied: events.occupied, priceCents: events.priceCents,
  status: events.status, publishedAt: events.publishedAt, cancelledAt: events.cancelledAt,
};

const owned = (organizerId: string, eventId: string) =>
  and(eq(events.id, eventId), eq(events.organizerId, organizerId));

/** Relógio de regra: now() do banco. */
async function dbNow(db: Db): Promise<Date> {
  const r = await db.execute<{ now: Date | string }>(sql`select now() as now`);
  return new Date(r.rows[0]!.now);
}

export async function listOwnEvents(db: Db, organizerId: string): Promise<OwnEvent[]> {
  return db
    .select(ownEventColumns)
    .from(events)
    .where(eq(events.organizerId, organizerId))
    .orderBy(asc(events.startsAt), asc(events.createdAt));
}

export async function findOwnEvent(db: Db, organizerId: string, eventId: string): Promise<OwnEvent | null> {
  const rows = await db.select(ownEventColumns).from(events).where(owned(organizerId, eventId));
  return rows[0] ?? null;
}

export async function createDraftEvent(
  db: Db,
  organizerId: string,
  input: EventFormInput,
): Promise<{ ok: true; id: string } | { ok: false; errors: string[] }> {
  const v = validateEventForm(input, await dbNow(db));
  if (!v.ok) return v;
  const id = newId('evt');
  await db.insert(events).values({
    id, organizerId, name: v.value.name, venue: v.value.venue, startsAt: v.value.startsAt,
    capacity: v.value.capacity, priceCents: v.value.priceCents, status: 'draft', occupied: 0,
  });
  return { ok: true, id };
}

export type UpdateResult =
  | { ok: true }
  | { ok: false; reason: 'not_found' | 'cancelled' | 'capacity_below_occupied' }
  | { ok: false; reason: 'invalid'; errors: string[] };

/**
 * Ordem: dono → cancelado → validação → UPDATE condicional (R03: occupied <= nova lotação, numa instrução só,
 * atômico contra compras simultâneas). Zero linhas: relê com dono e decide.
 */
export async function updateOwnEvent(
  db: Db,
  organizerId: string,
  eventId: string,
  input: EventFormInput,
): Promise<UpdateResult> {
  const current = await findOwnEvent(db, organizerId, eventId);
  if (!current) return { ok: false, reason: 'not_found' };
  if (current.status === 'cancelled') return { ok: false, reason: 'cancelled' };
  const v = validateEventForm(input, await dbNow(db));
  if (!v.ok) return { ok: false, reason: 'invalid', errors: v.errors };

  const done = await db
    .update(events)
    .set({
      name: v.value.name, venue: v.value.venue, startsAt: v.value.startsAt, capacity: v.value.capacity,
      priceCents: v.value.priceCents, updatedAt: sql`now()`,
    })
    .where(and(
      owned(organizerId, eventId),
      inArray(events.status, ['draft', 'published']),
      lte(events.occupied, v.value.capacity),
    ))
    .returning({ id: events.id });
  if (done.length > 0) return { ok: true };

  const after = await findOwnEvent(db, organizerId, eventId);
  if (!after) return { ok: false, reason: 'not_found' };
  if (after.status === 'cancelled') return { ok: false, reason: 'cancelled' };
  return { ok: false, reason: 'capacity_below_occupied' };
}

/** draft → published (R02). Já publicado: sem efeito. Cancelado: recusado (R11). */
export async function publishOwnEvent(
  db: Db,
  organizerId: string,
  eventId: string,
): Promise<'published' | 'already' | 'cancelled' | 'not_found'> {
  const done = await db
    .update(events)
    .set({ status: 'published', publishedAt: sql`now()`, updatedAt: sql`now()` })
    .where(and(owned(organizerId, eventId), eq(events.status, 'draft')))
    .returning({ id: events.id });
  if (done.length > 0) return 'published';
  const e = await findOwnEvent(db, organizerId, eventId);
  if (!e) return 'not_found';
  return e.status === 'cancelled' ? 'cancelled' : 'already';
}

/** Confere o dono e delega para cancelEvent (F03). Rascunho: recusado. Já cancelado: sem efeito. */
export async function cancelOwnEvent(
  db: Db,
  organizerId: string,
  eventId: string,
): Promise<'cancelled' | 'already' | 'draft' | 'not_found'> {
  const e = await findOwnEvent(db, organizerId, eventId);
  if (!e) return 'not_found';
  if (e.status === 'draft') return 'draft';
  if (e.status === 'cancelled') return 'already';
  if (await cancelEvent(db, eventId)) return 'cancelled';
  const after = await findOwnEvent(db, organizerId, eventId);
  if (!after) return 'not_found';
  return after.status === 'draft' ? 'draft' : 'already';
}
