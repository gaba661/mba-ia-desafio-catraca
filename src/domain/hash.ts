import { createHash } from 'node:crypto';

/** sha256 em hexadecimal (chave de parceiro e token de sessão são gravados só assim). */
export function sha256Hex(value: string): string {
  return createHash('sha256').update(value).digest('hex');
}
