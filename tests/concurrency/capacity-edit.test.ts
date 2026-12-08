// R03 sob concorrência: a edição de lotação (UPDATE condicional occupied <= nova lotação) disputa a linha do
// evento com compras simultâneas. 20 rodadas, cada uma num evento novo com lotação 5: 10 compras e uma edição
// para lotação 3 ao mesmo tempo. Resultado sempre coerente: (edição aceita, lotação 3, 3 compras) ou
// (edição rejeitada, lotação 5, 5 compras). Nunca ocupadas acima da lotação.
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { updateOwnEvent } from '../../src/events/organizer-events.js';
import { checkInvariants } from '../../src/sales/invariants.js';
import { purchaseTicket } from '../../src/sales/purchase.js';
import { insertEvent, insertOrganizer, openTestDb, truncateAll } from '../helpers/db.js';
import { CARD, drainGateway, makeAllDue, testGateway } from '../helpers/sales.js';

const ROUNDS = 20;
const BUYS = 10;

const t = openTestDb(20);
const gateway = testGateway();
let org = '';

beforeAll(async () => {
  await truncateAll(t.pool);
  org = await insertOrganizer(t.pool);
});
afterAll(() => t.close());

describe('edição de lotação concorrente com compras', () => {
  test(`${ROUNDS} rodadas: 10 compras + edição para 3 na mesma hora`, async () => {
    const outcomes = { accepted: 0, rejected: 0 };
    for (let round = 0; round < ROUNDS; round++) {
      const id = await insertEvent(t.pool, org, { capacity: 5 });
      const buys = Array.from({ length: BUYS }, (_, i) =>
        purchaseTicket({ db: t.db, gateway }, {
          eventId: id, cardNumber: CARD.approvedFast, buyer: { channel: 'partner', email: `c${round}-${i}@example.com` },
        }),
      );
      // A edição entra no meio das compras (posição varia por rodada).
      const at = round % (BUYS + 1);
      const edit = Promise.resolve().then(async () => {
        if (at > 0) await Promise.race([Promise.all(buys.slice(0, at)), new Promise((r) => setTimeout(r, at))]);
        return updateOwnEvent(t.db, org, id, {
          name: 'Evento teste', venue: 'Local', startsAt: '2099-01-01T21:00', capacity: '3', price: '10,00',
        });
      });
      const [results, edited] = await Promise.all([Promise.all(buys), edit]);
      const ok = results.filter((r) => r.ok).length;
      const soldOut = results.filter((r) => !r.ok && r.error === 'sold_out').length;
      expect(ok + soldOut).toBe(BUYS);

      const row = (await t.pool.query('select capacity, occupied from events where id = $1', [id])).rows[0];
      if (edited.ok) {
        outcomes.accepted++;
        expect({ capacity: row.capacity, occupied: row.occupied, ok }).toEqual({ capacity: 3, occupied: 3, ok: 3 });
      } else {
        outcomes.rejected++;
        expect(edited).toEqual({ ok: false, reason: 'capacity_below_occupied' });
        expect({ capacity: row.capacity, occupied: row.occupied, ok }).toEqual({ capacity: 5, occupied: 5, ok: 5 });
      }
    }
    expect(outcomes.accepted + outcomes.rejected).toBe(ROUNDS);

    await makeAllDue(t.pool);
    await drainGateway(t.db, t.pool, 30_000);
    expect(await checkInvariants(t.db)).toEqual([]);
  });
});
