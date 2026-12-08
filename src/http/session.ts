// Sessão por cookie (docs/arquitetura.md 4.6): token aleatório de 32 bytes no cookie catraca_session,
// banco guarda só o sha256. Também a persistência de contas usada pelo login e pelo cadastro.
import { randomBytes } from 'node:crypto';
import { and, eq, gt, sql } from 'drizzle-orm';
import type { FastifyInstance, FastifyReply } from 'fastify';
import type { Db } from '../db/client.js';
import { sessions, users } from '../db/schema.js';
import { sha256Hex } from '../domain/hash.js';
import { newId } from '../domain/ids.js';

export const SESSION_COOKIE = 'catraca_session';
export const SESSION_TTL_SECONDS = 604800;

export type CurrentUser = { id: string; name: string; email: string; role: 'participant' | 'organizer' };

declare module 'fastify' {
  interface FastifyRequest {
    currentUser: CurrentUser | null;
  }
}

/** 32 bytes aleatórios em base64url (43 caracteres). */
export function newSessionToken(): string {
  return randomBytes(32).toString('base64url');
}

/** Cria a sessão (7 dias pelo relógio do banco) e devolve o token puro (vai só para o cookie). */
export async function createSession(db: Db, userId: string): Promise<string> {
  const token = newSessionToken();
  await db.insert(sessions).values({
    id: sha256Hex(token),
    userId,
    expiresAt: sql`now() + make_interval(secs => ${SESSION_TTL_SECONDS})`,
  });
  return token;
}

/** Usuário da sessão não expirada cujo id é o sha256 do token; null se não houver. */
export async function findSessionUser(db: Db, token: string): Promise<CurrentUser | null> {
  if (!token) return null;
  const rows = await db
    .select({ id: users.id, name: users.name, email: users.email, role: users.role })
    .from(sessions)
    .innerJoin(users, eq(users.id, sessions.userId))
    .where(and(eq(sessions.id, sha256Hex(token)), gt(sessions.expiresAt, sql`now()`)))
    .limit(1);
  return rows[0] ?? null;
}

export async function deleteSession(db: Db, token: string): Promise<void> {
  if (!token) return;
  await db.delete(sessions).where(eq(sessions.id, sha256Hex(token)));
}

export async function findUserForLogin(
  db: Db,
  email: string,
): Promise<(CurrentUser & { passwordHash: string }) | null> {
  const rows = await db
    .select({ id: users.id, name: users.name, email: users.email, role: users.role, passwordHash: users.passwordHash })
    .from(users)
    .where(eq(users.email, email))
    .limit(1);
  return rows[0] ?? null;
}

function isUniqueViolation(e: unknown): boolean {
  for (let cur: unknown = e; cur && typeof cur === 'object'; cur = (cur as { cause?: unknown }).cause) {
    if ((cur as { code?: unknown }).code === '23505') return true;
  }
  return false;
}

/** Cadastro: o papel é sempre 'participant' (nunca vem do corpo). E-mail repetido pela violação de UNIQUE. */
export async function createParticipant(
  db: Db,
  input: { name: string; email: string; passwordHash: string },
): Promise<{ ok: true; user: CurrentUser } | { ok: false; reason: 'email_taken' }> {
  const user: CurrentUser = { id: newId('usr'), name: input.name, email: input.email, role: 'participant' };
  try {
    await db.insert(users).values({ ...user, passwordHash: input.passwordHash, role: 'participant' });
  } catch (e) {
    if (isUniqueViolation(e)) return { ok: false, reason: 'email_taken' };
    throw e;
  }
  return { ok: true, user };
}

/** Token do cookie da requisição ('' se ausente). */
export function sessionToken(cookies: Record<string, string | undefined>): string {
  return cookies[SESSION_COOKIE] ?? '';
}

/**
 * Hook global: preenche req.currentUser. Chamado direto em buildApp (escopo raiz, não encapsulado).
 * Sem cookie, não consulta o banco.
 */
export function registerSession(app: FastifyInstance, db: Db): void {
  app.decorateRequest('currentUser', null);
  app.addHook('onRequest', async (req) => {
    req.currentUser = null;
    const token = sessionToken(req.cookies);
    if (token) req.currentUser = await findSessionUser(db, token);
  });
}

export function setSessionCookie(reply: FastifyReply, token: string): void {
  reply.setCookie(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: 'lax',
    path: '/',
    maxAge: SESSION_TTL_SECONDS,
  });
}

export function clearSessionCookie(reply: FastifyReply): void {
  reply.clearCookie(SESSION_COOKIE, { httpOnly: true, sameSite: 'lax', path: '/' });
}
