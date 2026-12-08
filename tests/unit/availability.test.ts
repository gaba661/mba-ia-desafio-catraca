import { describe, expect, test } from 'vitest';
import { availableSeats } from '../../src/domain/availability.js';

describe('availableSeats', () => {
  test('publicado e rascunho: lotação menos ocupadas', () => {
    expect(availableSeats({ status: 'published', capacity: 5, occupied: 2 })).toBe(3);
    expect(availableSeats({ status: 'draft', capacity: 5, occupied: 0 })).toBe(5);
  });
  test('cheio → 0; cancelado → 0', () => {
    expect(availableSeats({ status: 'published', capacity: 5, occupied: 5 })).toBe(0);
    expect(availableSeats({ status: 'cancelled', capacity: 5, occupied: 3 })).toBe(0);
  });
});
