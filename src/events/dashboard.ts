// Painel do evento (R12), sempre com o dono (I4). Uma consulta agregada sobre tickets; Receita soma o preço
// gravado em cada ingresso confirmado (R03); Vagas disponíveis pela mesma regra da API (availableSeats).
import { sql } from 'drizzle-orm';
import type { Db } from '../db/client.js';
import { availableSeats } from '../domain/availability.js';
import type { EventStatus } from '../domain/event-rules.js';

export type Dashboard = {
  confirmed: number; pending: number; checkIns: number; availableSeats: number; revenueCents: number; refunded: number;
};

type Row = {
  status: EventStatus; capacity: number; occupied: number; confirmed: number; pending: number;
  check_ins: number; revenue_cents: number; refunded: number;
};

export async function getDashboard(db: Db, organizerId: string, eventId: string): Promise<Dashboard | null> {
  const r = await db.execute<Row>(sql`
    select e.status, e.capacity, e.occupied,
           count(t.id) filter (where t.status = 'confirmed')::int                                 as confirmed,
           count(t.id) filter (where t.status = 'pending')::int                                   as pending,
           count(t.id) filter (where t.status = 'confirmed' and t.checked_in_at is not null)::int as check_ins,
           coalesce(sum(t.price_cents) filter (where t.status = 'confirmed'), 0)::bigint          as revenue_cents,
           count(t.id) filter (where t.status = 'refunded')::int                                  as refunded
      from events e left join tickets t on t.event_id = e.id
     where e.id = ${eventId} and e.organizer_id = ${organizerId}
     group by e.id`);
  const row = r.rows[0];
  if (!row) return null;
  return {
    confirmed: Number(row.confirmed),
    pending: Number(row.pending),
    checkIns: Number(row.check_ins),
    availableSeats: availableSeats({
      status: row.status, capacity: Number(row.capacity), occupied: Number(row.occupied),
    }),
    revenueCents: Number(row.revenue_cents),
    refunded: Number(row.refunded),
  };
}
