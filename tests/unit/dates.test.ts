import { describe, expect, test } from 'vitest';
import {
  formatDateTime, isFuture, parseIsoWithOffset, parseLocalDateTime, toDatetimeLocal, toIsoOffset,
} from '../../src/domain/dates.js';

describe('datas em -03:00', () => {
  test('datetime-local é interpretado em America/Sao_Paulo', () => {
    expect(parseLocalDateTime('2026-12-15T21:00')?.toISOString()).toBe('2026-12-16T00:00:00.000Z');
    expect(parseLocalDateTime('2026-12-15T21:00:30')?.toISOString()).toBe('2026-12-16T00:00:30.000Z');
  });

  test('ida e volta', () => {
    const d = new Date('2026-12-16T00:00:00Z');
    expect(toIsoOffset(d)).toBe('2026-12-15T21:00:00-03:00');
    expect(toDatetimeLocal(d)).toBe('2026-12-15T21:00');
    expect(parseLocalDateTime(toDatetimeLocal(d))?.getTime()).toBe(d.getTime());
  });

  test('formatDateTime dd/MM/aaaa HH:mm', () => {
    expect(formatDateTime(new Date('2026-12-16T00:00:00Z'))).toBe('15/12/2026 21:00');
    expect(formatDateTime(new Date('2027-01-05T12:05:00Z'))).toBe('05/01/2027 09:05');
  });

  test.each(['', 'abc', '2026-13-01T10:00', '2026-02-30T10:00', '2026-12-15 21:00', '2026-12-15T25:00'])(
    'entrada inválida %j → null',
    (s) => {
      expect(parseLocalDateTime(s)).toBeNull();
    },
  );

  test('isFuture', () => {
    const now = new Date('2026-12-08T12:00:00Z');
    expect(isFuture(new Date('2026-12-08T12:00:01Z'), now)).toBe(true);
    expect(isFuture(new Date('2026-12-08T12:00:00Z'), now)).toBe(false);
    expect(isFuture(new Date('2020-01-01T00:00:00Z'), now)).toBe(false);
  });

  test('parseIsoWithOffset exige offset', () => {
    expect(parseIsoWithOffset('2026-12-15T21:00:00-03:00')?.toISOString()).toBe('2026-12-16T00:00:00.000Z');
    expect(parseIsoWithOffset('2026-12-15T21:00:00Z')?.toISOString()).toBe('2026-12-15T21:00:00.000Z');
    expect(parseIsoWithOffset('2026-12-15T21:00:00')).toBeNull();
    expect(parseIsoWithOffset('amanhã')).toBeNull();
  });
});
