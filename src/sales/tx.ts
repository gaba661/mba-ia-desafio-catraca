// Tipos e utilitários de transação compartilhados por sales/.
import type { Db } from '../db/client.js';

/** Transação do drizzle (o argumento de db.transaction). */
export type Tx = Parameters<Parameters<Db['transaction']>[0]>[0];

/** Código SQLSTATE e constraint de um erro do pg, mesmo embrulhado pelo drizzle (cause). */
export function pgError(e: unknown): { code?: string; constraint?: string } {
  let cur: unknown = e;
  for (let i = 0; i < 5 && cur && typeof cur === 'object'; i++) {
    const o = cur as { code?: unknown; constraint?: unknown; cause?: unknown };
    if (typeof o.code === 'string' && /^[0-9A-Z]{5}$/.test(o.code)) {
      return { code: o.code, constraint: typeof o.constraint === 'string' ? o.constraint : undefined };
    }
    cur = o.cause;
  }
  return {};
}
