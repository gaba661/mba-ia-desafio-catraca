import { scryptSync, timingSafeEqual } from 'node:crypto';
import { describe, expect, test } from 'vitest';
import { hashPassword, verifyPassword } from '../../src/domain/password.js';

describe('senha', () => {
  test('formato scrypt$N$r$p$salt$hash e verificação', async () => {
    const h = await hashPassword('organizador-a-123', 1024);
    expect(h).toMatch(/^scrypt\$1024\$8\$1\$[A-Za-z0-9+/=]+\$[A-Za-z0-9+/=]+$/);
    expect(await verifyPassword('organizador-a-123', h)).toBe(true);
    expect(await verifyPassword('organizador-a-124', h)).toBe(false);
  });

  test('salts diferentes geram hashes diferentes', async () => {
    const [a, b] = await Promise.all([hashPassword('x', 1024), hashPassword('x', 1024)]);
    expect(a).not.toBe(b);
  });

  test('conferível de fora só com node:crypto (como o contrato faz)', async () => {
    const h = await hashPassword('participante-123', 1024);
    const [, n, r, p, s, k] = h.split('$') as [string, string, string, string, string, string];
    const key = Buffer.from(k, 'base64');
    const d = scryptSync('participante-123', Buffer.from(s, 'base64'), key.length, { N: +n, r: +r, p: +p });
    expect(timingSafeEqual(d, key)).toBe(true);
  });

  test('hash malformado não verifica', async () => {
    expect(await verifyPassword('x', '')).toBe(false);
    expect(await verifyPassword('x', 'bcrypt$1$2$3$4$5')).toBe(false);
    expect(await verifyPassword('x', 'scrypt$1024$8$1$AAAA$')).toBe(false);
  });
});
