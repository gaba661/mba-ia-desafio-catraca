import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { loadEnv } from '../../src/config/env.js';
import { runSeed } from '../../src/db/seed.js';
import { sha256Hex } from '../../src/domain/hash.js';
import { TEXT } from '../../src/domain/messages.js';
import { buildApp } from '../../src/http/app.js';
import { PARTICIPANT_ONLY, requireOrganizer, requireParticipant, requireUser } from '../../src/http/guards.js';
import { createSession, SESSION_COOKIE } from '../../src/http/session.js';
import { openTestDb, truncateAll } from '../helpers/db.js';

const env = loadEnv();
const t = openTestDb();
let app: FastifyInstance;
const tokens: Record<string, string> = {};

async function userId(email: string): Promise<string> {
  const r = await t.pool.query('select id from users where email = $1', [email]);
  return r.rows[0].id;
}

beforeAll(async () => {
  await truncateAll(t.pool);
  await runSeed(t.db, env);
  tokens.orgA = await createSession(t.db, await userId('org.a@catraca.test'));
  tokens.orgB = await createSession(t.db, await userId('org.b@catraca.test'));
  tokens.par = await createSession(t.db, await userId('participante@catraca.test'));
  app = await buildApp({ db: t.db, env });
  app.get('/_p', { preHandler: requireParticipant }, async () => 'ok-p');
  app.get('/_u', { preHandler: requireUser }, async (req) => `ok-u ${req.currentUser?.role}`);
  app.post('/_o', { preHandler: requireOrganizer }, async () => 'ok-o');
});
afterAll(async () => {
  await app.close();
  await t.close();
});

const get = (url: string, token?: string) =>
  app.inject({ method: 'GET', url, cookies: token ? { [SESSION_COOKIE]: token } : {} });

describe('requireOrganizer em /organizador', () => {
  test('visitante → 302 /entrar?next=%2Forganizador, sem dados', async () => {
    const r = await get('/organizador');
    expect(r.statusCode).toBe(302);
    expect(r.headers.location).toBe('/entrar?next=%2Forganizador');
    expect(r.body).not.toContain('Organizador');
  });

  test('visitante com query → next codificado com a query', async () => {
    const r = await get('/organizador?x=1');
    expect(r.statusCode).toBe(302);
    expect(r.headers.location).toBe('/entrar?next=%2Forganizador%3Fx%3D1');
  });

  test('cookie desconhecido, hash usado como token e sessão expirada → visitante', async () => {
    expect((await get('/organizador', 'nao-existe')).statusCode).toBe(302);
    expect((await get('/organizador', sha256Hex(tokens.orgB!))).statusCode).toBe(302);
    const tk = await createSession(t.db, await userId('org.b@catraca.test'));
    expect((await get('/organizador', tk)).statusCode).toBe(200);
    await t.pool.query(`update sessions set expires_at = now() - interval '1 minute' where id = $1`, [sha256Hex(tk)]);
    const r = await get('/organizador', tk);
    expect(r.statusCode).toBe(302);
    expect(r.headers.location).toBe('/entrar?next=%2Forganizador');
  });

  test('participante → 403 HTML com a mensagem, nav do participante, sem Meus eventos', async () => {
    const r = await get('/organizador', tokens.par);
    expect(r.statusCode).toBe(403);
    expect(r.headers['content-type']).toMatch(/^text\/html/);
    expect(r.headers['cache-control']).toBe('no-store');
    expect(r.body).toContain(`<h1>${TEXT.organizerOnly}</h1>`);
    expect(r.body).toContain('Participante');
    expect(r.body).toContain('action="/sair"');
    expect(r.body).not.toContain('Meus eventos');
    expect(r.body).not.toContain('href="/organizador"');
  });

  test('organizador → 200 Meus eventos, sem a mensagem de acesso restrito', async () => {
    for (const [tk, name] of [[tokens.orgA, 'Organizador A'], [tokens.orgB, 'Organizador B']] as const) {
      const r = await get('/organizador', tk);
      expect(r.statusCode).toBe(200);
      expect(r.headers['cache-control']).toBe('no-store');
      expect(r.body).toContain('<h1>Meus eventos</h1>');
      expect(r.body).toContain('Nenhum evento por aqui ainda.');
      expect(r.body).toContain(name);
      expect(r.body).not.toContain(TEXT.organizerOnly);
    }
  });

  test('POST de visitante: next = caminho do Referer do mesmo host; sem Referer → /entrar', async () => {
    const withRef = await app.inject({
      method: 'POST', url: '/_o', headers: { host: 'localhost:3000', referer: 'http://localhost:3000/organizador?a=1' },
    });
    expect(withRef.statusCode).toBe(302);
    expect(withRef.headers.location).toBe('/entrar?next=%2Forganizador%3Fa%3D1');
    const noRef = await app.inject({ method: 'POST', url: '/_o' });
    expect(noRef.headers.location).toBe('/entrar');
    const other = await app.inject({
      method: 'POST', url: '/_o', headers: { host: 'localhost:3000', referer: 'http://evil.test/organizador' },
    });
    expect(other.headers.location).toBe('/entrar');
  });
});

describe('requireParticipant e requireUser', () => {
  test('requireParticipant: visitante 302, organizador 403, participante passa', async () => {
    const v = await get('/_p');
    expect(v.statusCode).toBe(302);
    expect(v.headers.location).toBe('/entrar?next=%2F_p');
    const o = await get('/_p', tokens.orgA);
    expect(o.statusCode).toBe(403);
    expect(o.body).toContain(PARTICIPANT_ONLY);
    const p = await get('/_p', tokens.par);
    expect(p.statusCode).toBe(200);
    expect(p.body).toBe('ok-p');
  });

  test('requireUser: visitante 302, qualquer papel passa', async () => {
    expect((await get('/_u')).statusCode).toBe(302);
    expect((await get('/_u', tokens.orgA)).body).toBe('ok-u organizer');
    expect((await get('/_u', tokens.par)).body).toBe('ok-u participant');
  });
});

describe('navegação em /', () => {
  test('visitante, participante e organizador veem a nav do papel', async () => {
    const v = await get('/');
    expect(v.body).toContain('href="/entrar"');
    const p = await get('/', tokens.par);
    expect(p.body).toContain('href="/meus-ingressos"');
    expect(p.body).not.toContain('href="/entrar"');
    const o = await get('/', tokens.orgA);
    expect(o.body).toContain('href="/organizador"');
    expect(o.body).toContain('Organizador A');
  });
});
