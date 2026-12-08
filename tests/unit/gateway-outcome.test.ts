import { describe, expect, test } from 'vitest';
import { cardOutcome, GATEWAY_DELAY_MS, gatewayDelayMs } from '../../src/domain/gateway-outcome.js';

describe('cardOutcome', () => {
  test.each([
    ['4000000000000001', 'approved', 'fast'],
    ['4000000000000002', 'declined', 'fast'],
    ['4000000000000003', 'approved', 'slow'],
    ['4000000000000004', 'declined', 'slow'],
    ['4000000000000000', 'declined', 'fast'],
    ['4000000000009999', 'declined', 'fast'],
    ['4000000000000005', 'declined', 'fast'],
  ])('%s → %s/%s', (card, outcome, speed) => {
    expect(cardOutcome(card)).toEqual({ outcome, speed });
  });
});

describe('gatewayDelayMs', () => {
  test('limites da faixa com rand 0 e quase 1', () => {
    expect(gatewayDelayMs('fast', 1, () => 0)).toBe(2000);
    expect(gatewayDelayMs('fast', 1, () => 0.999999)).toBe(3500);
    expect(gatewayDelayMs('slow', 1, () => 0)).toBe(31000);
    expect(gatewayDelayMs('slow', 1, () => 0.999999)).toBe(37000);
  });

  test('escala 0,01', () => {
    expect(gatewayDelayMs('fast', 0.01, () => 0)).toBe(20);
    expect(gatewayDelayMs('slow', 0.01, () => 0.5)).toBe(340);
  });

  test('sempre inteiro dentro da faixa × escala', () => {
    for (const speed of ['fast', 'slow'] as const) {
      const [min, max] = GATEWAY_DELAY_MS[speed];
      for (let i = 0; i < 500; i++) {
        const d = gatewayDelayMs(speed, 1);
        expect(Number.isInteger(d)).toBe(true);
        expect(d).toBeGreaterThanOrEqual(min);
        expect(d).toBeLessThanOrEqual(max);
      }
    }
  });
});
