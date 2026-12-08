// Evento à venda por id (para a vitrine da F05). Sem dono: não é da área de organizador. Só status 'published'.
import { and, eq } from 'drizzle-orm';
import type { Db } from '../db/client.js';
import { events } from '../db/schema.js';
import { availableSeats } from '../domain/availability.js';
import type { OnSaleEvent } from '../sales/availability.js';

export async function findPublishedEvent(db: Db, eventId: string): Promise<OnSaleEvent | null> {
  const rows = await db
    .select({
      id: events.id, name: events.name, venue: events.venue, startsAt: events.startsAt,
      priceCents: events.priceCents, capacity: events.capacity, occupied: events.occupied, status: events.status,
    })
    .from(events)
    .where(and(eq(events.id, eventId), eq(events.status, 'published')));
  const row = rows[0];
  if (!row) return null;
  const { status, ...e } = row;
  return { ...e, availableSeats: availableSeats({ status, ...e }) };
}
