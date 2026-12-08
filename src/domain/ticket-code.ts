import { randomInt } from 'node:crypto';

/** Sem 0/O/1/I/L (R09: código legível no check-in). */
export const TICKET_CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export const TICKET_CODE_LENGTH = 8;

export function newTicketCode(): string {
  let s = '';
  for (let i = 0; i < TICKET_CODE_LENGTH; i++) s += TICKET_CODE_ALPHABET[randomInt(TICKET_CODE_ALPHABET.length)];
  return s;
}

/** Entrada do check-in: trim + maiúsculas. */
export function normalizeTicketCode(input: string): string {
  return input.trim().toUpperCase();
}
