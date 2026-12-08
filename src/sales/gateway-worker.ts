// Worker de respostas do gateway (docs/arquitetura.md 4.2, R08, R11). Roda no processo do app (src/main.ts).
// Cada pedido vencido é entregue numa transação curta: reivindica o pedido (FOR UPDATE SKIP LOCKED) →
// trava o evento → transição condicional do ingresso (só a partir de 'pending') → recusa devolve a vaga →
// marca entregue com applied = <mudou?>. Resposta que chega depois do cancelamento não muda nada.
import { sql } from 'drizzle-orm';
import type { Db } from '../db/client.js';

export type GatewayWorker = { stop(): Promise<void> };

type DueRow = { id: number | string; ticket_id: string; outcome: 'approved' | 'declined'; event_id: string };

/** Entrega um pedido vencido; false se não havia nenhum livre. */
async function deliverOne(db: Db): Promise<boolean> {
  return db.transaction(async (tx) => {
    const due = await tx.execute<DueRow>(sql`
      select g.id, g.ticket_id, g.outcome, t.event_id
        from gateway_requests g join tickets t on t.id = g.ticket_id
       where g.status = 'scheduled' and g.respond_at <= now()
       order by g.respond_at
       limit 1
         for update of g skip locked`);
    const req = due.rows[0];
    if (!req) return false;

    await tx.execute(sql`select id from events where id = ${req.event_id} for update`);
    const next = req.outcome === 'approved' ? 'confirmed' : 'declined';
    const changed = await tx.execute(sql`
      update tickets set status = ${next}, updated_at = now()
       where id = ${req.ticket_id} and status = 'pending'`);
    const applied = (changed.rowCount ?? 0) > 0;
    if (applied && next === 'declined') {
      await tx.execute(sql`
        update events set occupied = occupied - 1, updated_at = now()
         where id = ${req.event_id} and status = 'published'`);
    }
    await tx.execute(sql`
      update gateway_requests set status = 'delivered', applied = ${applied}, delivered_at = now()
       where id = ${req.id}`);
    return true;
  });
}

/** Entrega até `limit` pedidos vencidos; devolve quantos entregou. */
export async function processDueGatewayRequests(db: Db, limit = 20): Promise<number> {
  let n = 0;
  while (n < limit && (await deliverOne(db))) n++;
  return n;
}

export function startGatewayWorker(
  db: Db,
  opts: { intervalMs?: number; onError?: (e: unknown) => void } = {},
): GatewayWorker {
  const intervalMs = opts.intervalMs ?? 250;
  const onError = opts.onError ?? ((e: unknown) => {
    process.stderr.write(`gateway-worker: ${e instanceof Error ? e.stack ?? e.message : String(e)}\n`);
  });
  let stopped = false;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let running: Promise<void> | null = null;

  const step = async () => {
    try {
      await processDueGatewayRequests(db);
    } catch (e) {
      onError(e);
    }
  };
  const schedule = () => {
    if (stopped) return;
    timer = setTimeout(() => {
      timer = null;
      running = step().finally(() => {
        running = null;
        schedule();
      });
    }, intervalMs);
  };
  schedule();

  return {
    async stop() {
      stopped = true;
      if (timer) clearTimeout(timer);
      timer = null;
      await running;
    },
  };
}
