import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { loadEnv } from '../../src/config/env.js';
import { createDb, createPool } from '../../src/db/client.js';
import { runSeed } from '../../src/db/seed.js';
import { sha256Hex } from '../../src/domain/hash.js';
import { hashPassword } from '../../src/domain/password.js';
import { buildApp } from '../../src/http/app.js';
import {
  createParticipant, createSession, deleteSession, findSessionUser, findUserForLogin, newSessionToken,
  SESSION_COOKIE,
} from '../../src/http/session.js';
import { openTestDb, truncateAll } from '../helpers/db.js';

const env = loadEnv();
const t = openTestDb();
let orgA: string;

beforeAll(async () => {
  await truncateAll(t.pool);
  await runSeed(t.db, env);
  const r = await t.pool.query(`select id from users where email = 'org.a@catraca.test'`);
  orgA = r.rows[0].id;
});
afterAll(() => t.close());

describe('sessão', () => {
  test('newSessionToken: 43 caracteres base64url, aleatório', () => {
    const a = newSessionToken();
    expect(a).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(newSessionToken()).not.toBe(a);
  });

  test('createSession grava só o sha256 e expira em 7 dias (± 1 min)', async () => {
    const token = await createSession(t.db, orgA);
    const r = await t.pool.query(
      `select id, extract(epoch from (expires_at - now()))::int as secs from sessions where user_id = $1`,
      [orgA],
    );
    const row = r.rows.find((x) => x.id === sha256Hex(token));
    expect(row).toBeDefined();
    expect(Math.abs(row.secs - 604800)).toBeLessThanOrEqual(60);
    const raw = await t.pool.query('select count(*)::int as n from sessions where id = $1', [token]);
    expect(raw.rows[0].n).toBe(0);
  });

  test('findSessionUser devolve o usuário; null para desconhecido, hash como token e expirada', async () => {
    const token = await createSession(t.db, orgA);
    expect(await findSessionUser(t.db, token)).toEqual({
      id: orgA, name: 'Organizador A', email: 'org.a@catraca.test', role: 'organizer',
    });
    expect(await findSessionUser(t.db, 'nao-existe')).toBeNull();
    expect(await findSessionUser(t.db, '')).toBeNull();
    expect(await findSessionUser(t.db, sha256Hex(token))).toBeNull();
    await t.pool.query(`update sessions set expires_at = now() - interval '1 minute' where id = $1`, [sha256Hex(token)]);
    expect(await findSessionUser(t.db, token)).toBeNull();
  });

  test('deleteSession apaga a linha', async () => {
    const token = await createSession(t.db, orgA);
    await deleteSession(t.db, token);
    const r = await t.pool.query('select count(*)::int as n from sessions where id = $1', [sha256Hex(token)]);
    expect(r.rows[0].n).toBe(0);
    expect(await findSessionUser(t.db, token)).toBeNull();
    await deleteSession(t.db, '');
  });

  test('findUserForLogin pelo e-mail exato (normalizado)', async () => {
    const u = await findUserForLogin(t.db, 'participante@catraca.test');
    expect(u).toMatchObject({ name: 'Participante', role: 'participant' });
    expect(u?.passwordHash).toMatch(/^scrypt\$/);
    expect(await findUserForLogin(t.db, 'ninguem@catraca.test')).toBeNull();
  });

  test('createParticipant cria participant; e-mail repetido → email_taken', async () => {
    const passwordHash = await hashPassword('senha123', env.SCRYPT_N);
    const r = await createParticipant(t.db, { name: 'Zé', email: 'ze.session@exemplo.test', passwordHash });
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.user).toMatchObject({ name: 'Zé', email: 'ze.session@exemplo.test', role: 'participant' });
    const dup = await createParticipant(t.db, { name: 'Outro', email: 'ze.session@exemplo.test', passwordHash });
    expect(dup).toEqual({ ok: false, reason: 'email_taken' });
    const n = await t.pool.query(`select count(*)::int as n from users where email = 'ze.session@exemplo.test'`);
    expect(n.rows[0].n).toBe(1);
  });

  test('hook preenche req.currentUser pelo cookie', async () => {
    const app = await buildApp({ db: t.db, env });
    app.get('/_me', async (req) => ({ user: req.currentUser }));
    try {
      const token = await createSession(t.db, orgA);
      const r = await app.inject({ method: 'GET', url: '/_me', cookies: { [SESSION_COOKIE]: token } });
      expect(r.json().user).toMatchObject({ id: orgA, role: 'organizer' });
      const v = await app.inject({ method: 'GET', url: '/_me' });
      expect(v.json().user).toBeNull();
      const x = await app.inject({ method: 'GET', url: '/_me', cookies: { [SESSION_COOKIE]: 'x' } });
      expect(x.json().user).toBeNull();
    } finally {
      await app.close();
    }
  });

  test('sem cookie, o hook não consulta o banco (app com banco fora responde a página)', async () => {
    const pool = createPool({ DATABASE_URL: 'postgres://x:y@127.0.0.1:1/z' }, 1);
    const app = await buildApp({ db: createDb(pool), env });
    try {
      // /entrar não consulta o banco (a vitrine em / passou a consultar, F05)
      const r = await app.inject({ method: 'GET', url: '/entrar' });
      expect(r.statusCode).toBe(200);
      const c = await app.inject({ method: 'GET', url: '/entrar', cookies: { [SESSION_COOKIE]: 'qualquer' } });
      expect(c.statusCode).toBe(500);
    } finally {
      await app.close();
      await pool.end();
    }
  });
});
