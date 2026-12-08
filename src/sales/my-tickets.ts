// "Meus ingressos" (R09): só os ingressos da conta (tickets.user_id = sessão), qualquer status do ingresso e do
// evento. Compras da API (user_id nulo) nunca aparecem, mesmo com o mesmo e-mail.
import { desc, eq } from 'drizzle-orm';
import type { Db } from '../db/client.js';
import { events, tickets } from '../db/schema.js';
import type { TicketStatus } from '../domain/messages.js';

export type MyTicket = {
  id: string; code: string; status: TicketStatus; priceCents: number; createdAt: Date;
  eventId: string; eventName: string; eventStartsAt: Date; eventVenue: string;
};

export async function listMyTickets(db: Db, userId: string): Promise<MyTicket[]> {
  return db
    .select({
      id: tickets.id, code: tickets.code, status: tickets.status, priceCents: tickets.priceCents,
      createdAt: tickets.createdAt, eventId: events.id, eventName: events.name, eventStartsAt: events.startsAt,
      eventVenue: events.venue,
    })
    .from(tickets)
    .innerJoin(events, eq(events.id, tickets.eventId))
    .where(eq(tickets.userId, userId))
    .orderBy(desc(tickets.createdAt), tickets.id);
}
