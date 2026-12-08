import { describe, expect, test } from 'vitest';
import { formatCents, parseReais } from '../../src/domain/money.js';

describe('parseReais', () => {
  test.each([
    ['100', 10000], ['100,00', 10000], ['100.00', 10000], ['100,5', 10050], [' 0,01 ', 1], ['1234567,89', 123456789],
  ])('%s → %i', (input, cents) => {
    expect(parseReais(input)).toBe(cents);
  });

  test.each(['0', '0,00', '-1', 'abc', '1.000,00', '', '10,123', '1,', ',5', '12345678'])('%j → null', (input) => {
    expect(parseReais(input)).toBeNull();
  });
});

describe('formatCents', () => {
  test('espaço comum U+0020 depois de R$', () => {
    expect(formatCents(35000)).toBe('R$ 350,00');
    expect(formatCents(35000).charCodeAt(2)).toBe(0x20);
  });
  test('milhar com ponto, zero e centavos', () => {
    expect(formatCents(123456)).toBe('R$ 1.234,56');
    expect(formatCents(0)).toBe('R$ 0,00');
    expect(formatCents(5)).toBe('R$ 0,05');
    expect(formatCents(123456789)).toBe('R$ 1.234.567,89');
  });
});
