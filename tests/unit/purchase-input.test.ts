import { describe, expect, test } from 'vitest';
import { isValidCardNumber, parsePurchaseBody } from '../../src/domain/purchase-input.js';

const CARD = '4000000000000001';

describe('parsePurchaseBody', () => {
  test('válido, com trim no e-mail e campos extras ignorados', () => {
    expect(parsePurchaseBody({ buyerEmail: ' ana@example.com ', cardNumber: CARD, extra: 1 })).toEqual({
      ok: true, buyerEmail: 'ana@example.com', cardNumber: CARD,
    });
  });

  test.each([
    ['buyerEmail ausente', { cardNumber: CARD }],
    ['buyerEmail vazio', { buyerEmail: '', cardNumber: CARD }],
    ['buyerEmail sem @', { buyerEmail: 'ana', cardNumber: CARD }],
    ['buyerEmail sem domínio com ponto', { buyerEmail: 'ana@x', cardNumber: CARD }],
    ['buyerEmail com espaço no meio', { buyerEmail: 'a na@example.com', cardNumber: CARD }],
    ['buyerEmail número', { buyerEmail: 1, cardNumber: CARD }],
    ['cardNumber ausente', { buyerEmail: 'ana@example.com' }],
    ['cardNumber 123', { buyerEmail: 'ana@example.com', cardNumber: '123' }],
    ['cardNumber 15 dígitos', { buyerEmail: 'ana@example.com', cardNumber: '400000000000001' }],
    ['cardNumber 17 dígitos', { buyerEmail: 'ana@example.com', cardNumber: '40000000000000011' }],
    ['cardNumber com letra', { buyerEmail: 'ana@example.com', cardNumber: '400000000000000a' }],
    ['cardNumber com espaços', { buyerEmail: 'ana@example.com', cardNumber: '4000 0000 0000 0001' }],
    ['cardNumber número JSON', { buyerEmail: 'ana@example.com', cardNumber: 4000000000000001 }],
    ['objeto vazio', {}],
    ['null', null],
    ['array', []],
    ['string', 'x'],
    ['undefined', undefined],
  ])('%s → inválido', (_n, body) => {
    expect(parsePurchaseBody(body)).toEqual({ ok: false });
  });
});

describe('isValidCardNumber', () => {
  test('16 dígitos sim; o resto não', () => {
    expect(isValidCardNumber(CARD)).toBe(true);
    expect(isValidCardNumber('4000000000000001\n')).toBe(false);
    expect(isValidCardNumber(' 4000000000000001')).toBe(false);
    expect(isValidCardNumber(4000000000000001)).toBe(false);
    expect(isValidCardNumber(undefined)).toBe(false);
  });
});
