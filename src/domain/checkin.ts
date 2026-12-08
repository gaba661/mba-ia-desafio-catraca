// Check-in (R10): decisão pura entre as cinco mensagens, na ordem do brief — a primeira situação verdadeira.
// Sem I/O: o serviço (events/checkin.ts) lê evento e ingresso e grava a marcação.
import type { EventStatus } from './event-rules.js';
import { CHECKIN, type TicketStatus } from './messages.js';

export type CheckinOutcome = 'invalid' | 'event_cancelled' | 'not_confirmed' | 'already_used' | 'allowed';

export type CheckinTicket = { eventId: string; status: TicketStatus; checkedIn: boolean };

/**
 * Ordem de R10: (1) inexistente ou de outro evento; (2) evento cancelado; (3) ingresso não confirmado;
 * (4) já passou pelo check-in; (5) entrada liberada.
 */
export function decideCheckin(eventId: string, eventStatus: EventStatus, ticket: CheckinTicket | null): CheckinOutcome {
  if (ticket === null || ticket.eventId !== eventId) return 'invalid';
  if (eventStatus === 'cancelled') return 'event_cancelled';
  if (ticket.status !== 'confirmed') return 'not_confirmed';
  if (ticket.checkedIn) return 'already_used';
  return 'allowed';
}

export const CHECKIN_MESSAGE: Readonly<Record<CheckinOutcome, string>> = {
  invalid: CHECKIN.invalid,
  event_cancelled: CHECKIN.eventCancelled,
  not_confirmed: CHECKIN.notConfirmed,
  already_used: CHECKIN.alreadyUsed,
  allowed: CHECKIN.allowed,
};
