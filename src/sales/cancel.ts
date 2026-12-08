// R11: cancelamento irreversível (docs/arquitetura.md 4.3). Uma transação:
// 1) evento published → cancelled, occupied = 0 (trava a linha do evento; zero linhas = nada acontece);
// 2) ingressos confirmados → refunded, pendentes → cancelled. A resposta tardia do gateway exige
//    status 'pending' e por isso não muda mais nada.
import { and, eq, inArray, sql } from 'drizzle-orm';
import type { Db } from '../db/client.js';
import { events, tickets } from '../db/schema.js';

/** Devolve true se cancelou; false se o evento não existe ou não está publicado. */
export async function cancelEvent(db: Db, eventId: string): Promise<boolean> {
  return db.transaction(async (tx) => {
    const done = await tx
      .update(events)
      .set({ status: 'cancelled', cancelledAt: sql`now()`, occupied: 0, updatedAt: sql`now()` })
      .where(and(eq(events.id, eventId), eq(events.status, 'published')))
      .returning({ id: events.id });
    if (done.length === 0) return false;
    await tx
      .update(tickets)
      .set({
        status: sql`case ${tickets.status} when 'confirmed' then 'refunded' else 'cancelled' end`,
        updatedAt: sql`now()`,
      })
      .where(and(eq(tickets.eventId, eventId), inArray(tickets.status, ['confirmed', 'pending'])));
    return true;
  });
}
