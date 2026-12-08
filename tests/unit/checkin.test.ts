// decideCheckin (R10): tabela exaustiva da ordem das verificações.
import { describe, expect, test } from 'vitest';
import { CHECKIN_MESSAGE, decideCheckin, type CheckinOutcome } from '../../src/domain/checkin.js';
import type { EventStatus } from '../../src/domain/event-rules.js';
import { CHECKIN, type TicketStatus } from '../../src/domain/messages.js';
import { normalizeTicketCode } from '../../src/domain/ticket-code.js';

const EVENT_STATUSES: EventStatus[] = ['draft', 'published', 'cancelled'];
const TICKET_STATUSES: TicketStatus[] = ['pending', 'confirmed', 'declined', 'cancelled', 'refunded'];
const BOOLS = [false, true];
const E = 'evt_aaaaaaaaaaa1';
const OTHER = 'evt_bbbbbbbbbbb2';

describe('decideCheckin', () => {
  test('ingresso inexistente: invalid em qualquer status do evento', () => {
    for (const es of EVENT_STATUSES) expect(decideCheckin(E, es, null)).toBe('invalid');
  });

  test('ingresso de outro evento: sempre invalid (item 1 antes de todos)', () => {
    for (const es of EVENT_STATUSES)
      for (const ts of TICKET_STATUSES)
        for (const ci of BOOLS)
          expect(decideCheckin(E, es, { eventId: OTHER, status: ts, checkedIn: ci })).toBe('invalid');
  });

  test('evento cancelado: event_cancelled para todo ingresso do evento (item 2 antes do 3 e do 4)', () => {
    for (const ts of TICKET_STATUSES)
      for (const ci of BOOLS)
        expect(decideCheckin(E, 'cancelled', { eventId: E, status: ts, checkedIn: ci })).toBe('event_cancelled');
  });

  test('evento não cancelado, ingresso não confirmado: not_confirmed, com ou sem check-in (3 antes do 4)', () => {
    for (const es of ['draft', 'published'] as const)
      for (const ts of ['pending', 'declined', 'cancelled', 'refunded'] as const)
        for (const ci of BOOLS)
          expect(decideCheckin(E, es, { eventId: E, status: ts, checkedIn: ci })).toBe('not_confirmed');
  });

  test('confirmado com check-in: already_used; sem: allowed', () => {
    for (const es of ['draft', 'published'] as const) {
      expect(decideCheckin(E, es, { eventId: E, status: 'confirmed', checkedIn: true })).toBe('already_used');
      expect(decideCheckin(E, es, { eventId: E, status: 'confirmed', checkedIn: false })).toBe('allowed');
    }
  });
});

describe('CHECKIN_MESSAGE', () => {
  test('usa os literais do brief de messages.ts', () => {
    const expected: Record<CheckinOutcome, string> = {
      invalid: CHECKIN.invalid,
      event_cancelled: CHECKIN.eventCancelled,
      not_confirmed: CHECKIN.notConfirmed,
      already_used: CHECKIN.alreadyUsed,
      allowed: CHECKIN.allowed,
    };
    expect(CHECKIN_MESSAGE).toEqual(expected);
    expect(new Set(Object.values(CHECKIN_MESSAGE))).toEqual(new Set(Object.values(CHECKIN)));
  });
});

describe('normalizeTicketCode no check-in', () => {
  test('trim + maiúsculas', () => {
    expect(normalizeTicketCode('  k7q2m9xa\t')).toBe('K7Q2M9XA');
    expect(normalizeTicketCode('   ')).toBe('');
  });
});
