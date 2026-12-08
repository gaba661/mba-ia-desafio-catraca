// Seed idempotente: as três contas e a chave de parceiro do README (seção Credenciais).
// Rodar de novo não duplica e restaura nome, papel e senha das contas; recria a chave se apagada.
import { sql } from 'drizzle-orm';
import type { Env } from '../config/env.js';
import { sha256Hex } from '../domain/hash.js';
import { newId } from '../domain/ids.js';
import { hashPassword } from '../domain/password.js';
import type { Db } from './client.js';
import { partnerKeys, users } from './schema.js';

export const SEED_USERS = [
  { name: 'Organizador A', email: 'org.a@catraca.test', password: 'organizador-a-123', role: 'organizer' },
  { name: 'Organizador B', email: 'org.b@catraca.test', password: 'organizador-b-123', role: 'organizer' },
  { name: 'Participante', email: 'participante@catraca.test', password: 'participante-123', role: 'participant' },
] as const;

export const SEED_PARTNER_KEY = { name: 'Parceiro demo', key: 'pk_catraca_demo_7f3a9c2e51d84b06' } as const;

export async function runSeed(db: Db, env: Pick<Env, 'SCRYPT_N'>): Promise<{ users: number; partnerKeys: number }> {
  const rows = await Promise.all(
    SEED_USERS.map(async (u) => ({
      id: newId('usr'),
      name: u.name,
      email: u.email,
      passwordHash: await hashPassword(u.password, env.SCRYPT_N),
      role: u.role,
    })),
  );
  await db.transaction(async (tx) => {
    await tx
      .insert(users)
      .values(rows)
      .onConflictDoUpdate({
        target: users.email,
        set: {
          name: sql`excluded.name`,
          role: sql`excluded.role`,
          passwordHash: sql`excluded.password_hash`,
        },
      });
    await tx
      .insert(partnerKeys)
      .values({ id: newId('ptn'), name: SEED_PARTNER_KEY.name, keyHash: sha256Hex(SEED_PARTNER_KEY.key) })
      .onConflictDoNothing({ target: partnerKeys.keyHash });
  });
  return { users: rows.length, partnerKeys: 1 };
}
