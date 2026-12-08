// Visão do ingresso para a API de parceiros (R09): qualquer canal, qualquer status de evento.
import { eq } from 'drizzle-orm';
import type { Db } from '../db/client.js';
import { tickets } from '../db/schema.js';
import type { TicketStatus } from '../domain/messages.js';

export type TicketView = { ticketId: string; code: string; eventId: string; status: TicketStatus; checkedIn: boolean };

export async function findTicket(db: Db, ticketId: string): Promise<TicketView | null> {
  const rows = await db
    .select({ id: tickets.id, code: tickets.code, eventId: tickets.eventId, status: tickets.status, checkedInAt: tickets.checkedInAt })
    .from(tickets)
    .where(eq(tickets.id, ticketId));
  const t = rows[0];
  return t ? { ticketId: t.id, code: t.code, eventId: t.eventId, status: t.status, checkedIn: t.checkedInAt !== null } : null;
}
