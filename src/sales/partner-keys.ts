// Chave de parceiro (X-Api-Key): o banco guarda só o sha256. Uma consulta por requisição, sem cache.
import { eq } from 'drizzle-orm';
import type { Db } from '../db/client.js';
import { partnerKeys } from '../db/schema.js';
import { sha256Hex } from '../domain/hash.js';

export async function isValidPartnerKey(db: Db, key: string | undefined): Promise<boolean> {
  if (typeof key !== 'string' || key.length === 0) return false;
  const rows = await db.select({ id: partnerKeys.id }).from(partnerKeys).where(eq(partnerKeys.keyHash, sha256Hex(key))).limit(1);
  return rows.length > 0;
}
