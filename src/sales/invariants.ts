// I1 e I2 (docs/arquitetura.md 3), mais I3 (um pedido ao gateway por ingresso). Lista vazia = ok.
import { sql } from 'drizzle-orm';
import type { Db } from '../db/client.js';

export async function checkInvariants(db: Db): Promise<string[]> {
  const out: string[] = [];
  const i1 = await db.execute<{ id: string; occupied: number; expected: number }>(sql`
    select e.id, e.occupied, case when e.status = 'cancelled' then 0 else
      (select count(*)::int from tickets t where t.event_id = e.id and t.status in ('pending','confirmed')) end as expected
      from events e`);
  for (const r of i1.rows) if (Number(r.occupied) !== Number(r.expected)) out.push(`I1 ${r.id}: occupied=${r.occupied} esperado=${r.expected}`);
  const i2 = await db.execute<{ id: string }>(sql`select id from events where occupied < 0 or occupied > capacity`);
  for (const r of i2.rows) out.push(`I2 ${r.id}: occupied fora de [0, capacity]`);
  const canc = await db.execute<{ id: string }>(sql`
    select t.id from tickets t join events e on e.id = t.event_id
     where e.status = 'cancelled' and t.status in ('pending','confirmed')`);
  for (const r of canc.rows) out.push(`I1 ${r.id}: ingresso ativo em evento cancelado`);
  const i3 = await db.execute<{ id: string }>(sql`
    select t.id from tickets t left join gateway_requests g on g.ticket_id = t.id
     where t.channel = 'partner' and g.id is null`);
  for (const r of i3.rows) out.push(`I3 ${r.id}: ingresso de parceiro sem pedido ao gateway`);
  const i3b = await db.execute<{ id: string }>(sql`
    select id::text from gateway_requests where (status = 'scheduled') <> (applied is null)`);
  for (const r of i3b.rows) out.push(`I3 pedido ${r.id}: applied incoerente com status`);
  return out;
}
