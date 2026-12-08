import { randomInt } from 'node:crypto';

export type IdPrefix = 'usr' | 'evt' | 'tkt' | 'ptn';
const ALPHABET = 'abcdefghijklmnopqrstuvwxyz234567';
const LEN = 12;

/** "<prefixo>_" + 12 caracteres base32 aleatórios. */
export function newId(prefix: IdPrefix): string {
  let s = '';
  for (let i = 0; i < LEN; i++) s += ALPHABET[randomInt(ALPHABET.length)];
  return `${prefix}_${s}`;
}

export function isId(prefix: IdPrefix, value: string): boolean {
  return new RegExp(`^${prefix}_[a-z2-7]{${LEN}}$`).test(value);
}
