import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { cancelEvent } from '../../src/sales/cancel.js';
import { insertEvent, insertOrganizer, openTestDb, truncateAll } from '../helpers/db.js';

const t = openTestDb();
let org = '';
beforeAll(async () => {
  await truncateAll(t.pool);
  org = await insertOrganizer(t.pool);
});
afterAll(() => t.close());

async function insertTicket(eventId: string, id: string, code: string, status: string): Promise<void> {
  await t.pool.query(
    `insert into tickets (id, event_id, code, status, channel, buyer_email, price_cents)
     values ($1, $2, $3, $4, 'partner', 'a@b.test', 1000)`,
    [id, eventId, code, status],
  );
}

describe('cancelEvent', () => {
  test('confirmado → refunded, pendente → cancelled, recusado intacto, occupied 0', async () => {
    const evt = await insertEvent(t.pool, org, { capacity: 5 });
    await t.pool.query('update events set occupied = 2 where id = $1', [evt]);
    await insertTicket(evt, 'tkt_c', 'AAAAAAA2', 'confirmed');
    await insertTicket(evt, 'tkt_p', 'AAAAAAA3', 'pending');
    await insertTicket(evt, 'tkt_d', 'AAAAAAA4', 'declined');

    expect(await cancelEvent(t.db, evt)).toBe(true);
    const tk = await t.pool.query('select id, status from tickets where event_id = $1 order by id', [evt]);
    expect(Object.fromEntries(tk.rows.map((r) => [r.id, r.status]))).toEqual({
      tkt_c: 'refunded', tkt_d: 'declined', tkt_p: 'cancelled',
    });
    const ev = await t.pool.query('select status, occupied, cancelled_at is not null as c from events where id = $1', [evt]);
    expect(ev.rows[0]).toEqual({ status: 'cancelled', occupied: 0, c: true });

    expect(await cancelEvent(t.db, evt)).toBe(false);
  });

  test('rascunho e inexistente não mudam', async () => {
    const evt = await insertEvent(t.pool, org, { status: 'draft' });
    expect(await cancelEvent(t.db, evt)).toBe(false);
    const ev = await t.pool.query('select status from events where id = $1', [evt]);
    expect(ev.rows[0].status).toBe('draft');
    expect(await cancelEvent(t.db, 'evt_inexistente')).toBe(false);
  });
});
