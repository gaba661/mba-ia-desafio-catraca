import { describe, expect, test } from 'vitest';
import { newTicketCode, normalizeTicketCode } from '../../src/domain/ticket-code.js';

describe('código do ingresso', () => {
  test('8 caracteres do alfabeto, sem 0 O 1 I L', () => {
    for (let i = 0; i < 2000; i++) {
      const c = newTicketCode();
      expect(c).toMatch(/^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{8}$/);
      expect(c).not.toMatch(/[0O1IL]/);
    }
  });

  test('normaliza com trim e maiúsculas', () => {
    expect(normalizeTicketCode(' k7q2m9xa ')).toBe('K7Q2M9XA');
  });
});
