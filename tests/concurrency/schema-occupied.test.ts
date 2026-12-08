// Placeholder da suíte de concorrência (a F03 acrescenta burst.test.ts e mixed.test.ts e pode substituir
// este arquivo): prova a barreira do schema para R07 com UPDATE condicional sob disputa real.
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { insertEvent, insertOrganizer, openTestDb, truncateAll } from '../helpers/db.js';

const t = openTestDb(20);
let org = '';
beforeAll(async () => {
  await truncateAll(t.pool);
  org = await insertOrganizer(t.pool);
});
afterAll(() => t.close());

describe('events.occupied sob concorrência', () => {
  test.each([1, 2, 3, 4, 5])('rodada %i: 30 UPDATEs condicionais simultâneos, lotação 5 → exatamente 5', async () => {
    const evt = await insertEvent(t.pool, org, { capacity: 5 });
    const results = await Promise.all(
      Array.from({ length: 30 }, () =>
        t.pool.query(
          `update events set occupied = occupied + 1, updated_at = now()
           where id = $1 and status = 'published' and occupied < capacity returning occupied`,
          [evt],
        ),
      ),
    );
    expect(results.reduce((n, r) => n + (r.rowCount ?? 0), 0)).toBe(5);
    const r = await t.pool.query('select occupied from events where id = $1', [evt]);
    expect(r.rows[0].occupied).toBe(5);
  });

  test('UPDATE incondicional além da lotação falha com 23514 (segunda barreira)', async () => {
    const evt = await insertEvent(t.pool, org, { capacity: 1 });
    await t.pool.query('update events set occupied = occupied + 1 where id = $1', [evt]);
    await expect(t.pool.query('update events set occupied = occupied + 1 where id = $1', [evt]))
      .rejects.toMatchObject({ code: '23514' });
  });
});
