import { afterAll, beforeEach, describe, expect, test } from 'vitest';
import { migrate, withStartupLock } from '../../src/db/migrate.js';
import { insertEvent, insertOrganizer, openTestDb, truncateAll } from '../helpers/db.js';

const t = openTestDb();
afterAll(() => t.close());
beforeEach(() => truncateAll(t.pool));

async function pgCode(p: Promise<unknown>): Promise<string | undefined> {
  try {
    await p;
    return undefined;
  } catch (e) {
    return (e as { code?: string }).code;
  }
}

describe('schema', () => {
  test('migration aplicada de novo não falha (idempotente)', async () => {
    await withStartupLock(t.pool, () => migrate(t.db));
    await withStartupLock(t.pool, () => migrate(t.db));
    const r = await t.pool.query(
      `select table_name from information_schema.tables where table_schema = 'public' order by table_name`,
    );
    expect(r.rows.map((x) => x.table_name)).toEqual(
      expect.arrayContaining(['events', 'gateway_requests', 'partner_keys', 'sessions', 'tickets', 'users']),
    );
  });

  test('CHECKs de evento: lotação, preço, status, ocupação', async () => {
    const org = await insertOrganizer(t.pool);
    expect(await pgCode(insertEvent(t.pool, org, { capacity: 0 }))).toBe('23514');
    expect(await pgCode(insertEvent(t.pool, org, { priceCents: 0 }))).toBe('23514');
    expect(await pgCode(t.pool.query(
      `insert into events (id, organizer_id, name, starts_at, venue, capacity, price_cents, status)
       values ('evt_x', $1, 'x', now(), 'x', 1, 1, 'foo')`, [org],
    ))).toBe('23514');
    const evt = await insertEvent(t.pool, org, { capacity: 2 });
    expect(await pgCode(t.pool.query('update events set occupied = 3 where id = $1', [evt]))).toBe('23514');
    expect(await pgCode(t.pool.query('update events set occupied = -1 where id = $1', [evt]))).toBe('23514');
    expect(await pgCode(t.pool.query('update events set occupied = 2 where id = $1', [evt]))).toBeUndefined();
  });

  test('e-mail com maiúscula é recusado; e-mail único', async () => {
    expect(await pgCode(t.pool.query(
      `insert into users (id, name, email, password_hash, role) values ('usr_a', 'A', 'A@x.test', 'h', 'organizer')`,
    ))).toBe('23514');
    await insertOrganizer(t.pool, 'dup@x.test');
    expect(await pgCode(insertOrganizer(t.pool, 'dup@x.test'))).toBe('23505');
  });

  test('papel e status de ingresso fora da lista são recusados', async () => {
    expect(await pgCode(t.pool.query(
      `insert into users (id, name, email, password_hash, role) values ('usr_b', 'B', 'b@x.test', 'h', 'admin')`,
    ))).toBe('23514');
    const org = await insertOrganizer(t.pool);
    const evt = await insertEvent(t.pool, org);
    expect(await pgCode(t.pool.query(
      `insert into tickets (id, event_id, code, status, channel, price_cents) values ('tkt_x', $1, 'AAAA2222', 'foo', 'web', 1)`,
      [evt],
    ))).toBe('23514');
  });
});
