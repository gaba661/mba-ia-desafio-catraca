// Consulta de disponibilidade (R02, R05): lida pela API de parceiros (F03), painel (F04) e vitrine (F05).
import { asc, eq } from 'drizzle-orm';
import type { Db } from '../db/client.js';
import { events } from '../db/schema.js';
import { availableSeats } from '../domain/availability.js';

export type OnSaleEvent = {
  id: string; name: string; venue: string; startsAt: Date; priceCents: number;
  capacity: number; occupied: number; availableSeats: number;
};

/** Eventos à venda: exatamente status = 'published', por starts_at, id. */
export async function listOnSaleEvents(db: Db): Promise<OnSaleEvent[]> {
  const rows = await db
    .select({
      id: events.id, name: events.name, venue: events.venue, startsAt: events.startsAt,
      priceCents: events.priceCents, capacity: events.capacity, occupied: events.occupied, status: events.status,
    })
    .from(events)
    .where(eq(events.status, 'published'))
    .orderBy(asc(events.startsAt), asc(events.id));
  return rows.map(({ status, ...e }) => ({ ...e, availableSeats: availableSeats({ status, ...e }) }));
}

export type EventAvailability = {
  status: 'draft' | 'published' | 'cancelled'; capacity: number; occupied: number; availableSeats: number;
};

/** Qualquer status; null se o evento não existe. Cancelado → availableSeats 0. */
export async function getEventAvailability(db: Db, eventId: string): Promise<EventAvailability | null> {
  const rows = await db
    .select({ status: events.status, capacity: events.capacity, occupied: events.occupied })
    .from(events)
    .where(eq(events.id, eventId));
  const e = rows[0];
  return e ? { ...e, availableSeats: availableSeats(e) } : null;
}
