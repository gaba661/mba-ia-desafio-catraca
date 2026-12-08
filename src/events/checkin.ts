// Check-in (F06, R10) na área de organizador. Uma transação: trava a linha do evento do dono (I4, regra de
// travas de AGENTS.md), lê o ingresso pelo código normalizado, decide (domain/checkin.ts) e, só quando a
// decisão é "Entrada liberada", grava checked_in_at com UPDATE condicional (status confirmed e ainda sem
// check-in). Zero linhas: relê e decide de novo; nunca devolve 'allowed' sem a linha atualizada.
import { sql } from 'drizzle-orm';
import type { Db } from '../db/client.js';
import { decideCheckin, type CheckinOutcome, type CheckinTicket } from '../domain/checkin.js';
import type { EventStatus } from '../domain/event-rules.js';
import type { TicketStatus } from '../domain/messages.js';
import { normalizeTicketCode } from '../domain/ticket-code.js';

type Tx = Parameters<Parameters<Db['transaction']>[0]>[0];

const MAX_ATTEMPTS = 3;

type TicketRow = { id: string; event_id: string; status: TicketStatus; checked_in_at: Date | string | null };

async function findByCode(tx: Tx, code: string): Promise<(CheckinTicket & { id: string }) | null> {
  if (code === '') return null;
  const r = await tx.execute<TicketRow>(
    sql`select id, event_id, status, checked_in_at from tickets where code = ${code}`,
  );
  const row = r.rows[0];
  if (!row) return null;
  return { id: row.id, eventId: row.event_id, status: row.status, checkedIn: row.checked_in_at !== null };
}

/**
 * Check-in pelo código digitado no evento do organizador. Evento inexistente ou de outro → 'not_found'
 * (antes de olhar o código, nada gravado).
 */
export async function checkInByCode(
  db: Db,
  organizerId: string,
  eventId: string,
  rawCode: unknown,
): Promise<CheckinOutcome | 'not_found'> {
  const code = typeof rawCode === 'string' ? normalizeTicketCode(rawCode) : '';
  return db.transaction(async (tx) => {
    const ev = await tx.execute<{ id: string; status: EventStatus }>(
      sql`select id, status from events where id = ${eventId} and organizer_id = ${organizerId} for update`,
    );
    const event = ev.rows[0];
    if (!event) return 'not_found';

    for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
      const ticket = await findByCode(tx, code);
      const outcome = decideCheckin(event.id, event.status, ticket);
      if (outcome !== 'allowed' || !ticket) return outcome;
      const done = await tx.execute<{ id: string }>(sql`
        update tickets set checked_in_at = now(), updated_at = now()
         where id = ${ticket.id} and event_id = ${event.id} and status = 'confirmed' and checked_in_at is null
        returning id`);
      if (done.rows.length > 0) return 'allowed';
    }
    throw new Error(`check-in: decisão instável após ${MAX_ATTEMPTS} tentativas`);
  });
}
