import { describe, expect, test } from 'vitest';
import { isId, newId } from '../../src/domain/ids.js';

describe('ids', () => {
  test.each(['usr', 'evt', 'tkt', 'ptn'] as const)('formato %s_', (p) => {
    const id = newId(p);
    expect(id).toMatch(/^(usr|evt|tkt|ptn)_[a-z2-7]{12}$/);
    expect(id.startsWith(`${p}_`)).toBe(true);
    expect(isId(p, id)).toBe(true);
  });

  test('10 000 IDs sem repetição', () => {
    const s = new Set(Array.from({ length: 10_000 }, () => newId('evt')));
    expect(s.size).toBe(10_000);
  });

  test('isId recusa outro prefixo e formato errado', () => {
    expect(isId('evt', newId('tkt'))).toBe(false);
    expect(isId('evt', 'evt_ABCDEFGHIJKL')).toBe(false);
    expect(isId('evt', 'evt_abc')).toBe(false);
  });
});
