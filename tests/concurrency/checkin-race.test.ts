// Check-in sob concorrência (R10, item 5; docs/arquitetura.md 4.10):
// - 10 check-ins simultâneos do mesmo código → exatamente 1 allowed e 9 already_used;
// - check-in simultâneo ao cancelamento → resultado coerente com a ordem em que a trava do evento foi obtida.
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { checkInByCode } from '../../src/events/checkin.js';
import { cancelOwnEvent } from '../../src/events/organizer-events.js';
import { processDueGatewayRequests } from '../../src/sales/gateway-worker.js';
import { checkInvariants } from '../../src/sales/invariants.js';
import { purchaseTicket } from '../../src/sales/purchase.js';
import { insertEvent, insertOrganizer, openTestDb, truncateAll } from '../helpers/db.js';
import { CARD, makeAllDue, testGateway } from '../helpers/sales.js';

const ROUNDS = 20;
const PARALLEL = 10;

const t = openTestDb(20);
const gateway = testGateway();
let org = '';

beforeAll(async () => {
  await truncateAll(t.pool);
  org = await insertOrganizer(t.pool);
});
afterAll(async () => {
  expect(await checkInvariants(t.db)).toEqual([]);
  await t.close();
});

async function eventWithConfirmedTicket(): Promise<{ eventId: string; ticketId: string; code: string }> {
  const eventId = await insertEvent(t.pool, org, { capacity: 2 });
  const r = await purchaseTicket({ db: t.db, gateway }, {
    eventId, cardNumber: CARD.approvedFast, buyer: { channel: 'partner', email: 'c@example.com' },
  });
  if (!r.ok) throw new Error(r.error);
  await makeAllDue(t.pool);
  await processDueGatewayRequests(t.db);
  const s = (await t.pool.query('select status from tickets where id = $1', [r.ticket.id])).rows[0].status;
  expect(s).toBe('confirmed');
  return { eventId, ticketId: r.ticket.id, code: r.ticket.code };
}

const checkedInAt = async (id: string) =>
  (await t.pool.query('select status, checked_in_at from tickets where id = $1', [id])).rows[0];

describe('check-in concorrente', () => {
  test(`${ROUNDS} rodadas: ${PARALLEL} check-ins simultâneos do mesmo código → exatamente um allowed`, async () => {
    for (let round = 0; round < ROUNDS; round++) {
      const { eventId, ticketId, code } = await eventWithConfirmedTicket();
      const results = await Promise.all(
        Array.from({ length: PARALLEL }, () => checkInByCode(t.db, org, eventId, code)),
      );
      expect(results.filter((r) => r === 'allowed')).toHaveLength(1);
      expect(results.filter((r) => r === 'already_used')).toHaveLength(PARALLEL - 1);
      expect((await checkedInAt(ticketId)).checked_in_at).not.toBeNull();
    }
  });

  test(`${ROUNDS} rodadas: check-in simultâneo ao cancelamento → resultado coerente`, async () => {
    const seen = { allowed: 0, event_cancelled: 0 };
    for (let round = 0; round < ROUNDS; round++) {
      const { eventId, ticketId, code } = await eventWithConfirmedTicket();
      // A ordem de partida alterna por rodada; quem pega a trava do evento primeiro decide.
      const startCheckin = () => checkInByCode(t.db, org, eventId, code);
      const startCancel = () => cancelOwnEvent(t.db, org, eventId);
      let chk: Awaited<ReturnType<typeof startCheckin>>;
      let cancel: Awaited<ReturnType<typeof startCancel>>;
      if (round % 2 === 0) [cancel, chk] = await Promise.all([startCancel(), startCheckin()]);
      else [chk, cancel] = await Promise.all([startCheckin(), startCancel()]);
      expect(cancel).toBe('cancelled');
      const after = await checkedInAt(ticketId);
      expect(after.status).toBe('refunded');
      expect(['allowed', 'event_cancelled']).toContain(chk);
      if (chk === 'allowed') expect(after.checked_in_at).not.toBeNull();
      else expect(after.checked_in_at).toBeNull();
      seen[chk as keyof typeof seen]++;
    }
    expect(seen.allowed + seen.event_cancelled).toBe(ROUNDS);
  });
});
