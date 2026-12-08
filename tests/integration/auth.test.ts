import { afterAll, beforeAll, beforeEach, describe, expect, test } from 'vitest';
import type { FastifyInstance, LightMyRequestResponse } from 'fastify';
import { loadEnv } from '../../src/config/env.js';
import { runSeed, SEED_USERS } from '../../src/db/seed.js';
import { ACCOUNT_TEXT } from '../../src/domain/account.js';
import { sha256Hex } from '../../src/domain/hash.js';
import { TEXT } from '../../src/domain/messages.js';
import { buildApp } from '../../src/http/app.js';
import { SESSION_COOKIE } from '../../src/http/session.js';
import { openTestDb, truncateAll } from '../helpers/db.js';

const env = loadEnv();
const t = openTestDb();
let app: FastifyInstance;

beforeAll(async () => {
  app = await buildApp({ db: t.db, env });
});
beforeEach(async () => {
  await truncateAll(t.pool);
  await runSeed(t.db, env);
});
afterAll(async () => {
  await app.close();
  await t.close();
});

const form = (url: string, fields: Record<string, string>, cookie?: string) =>
  app.inject({
    method: 'POST',
    url,
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    payload: new URLSearchParams(fields).toString(),
    cookies: cookie ? { [SESSION_COOKIE]: cookie } : {},
  });

function sessionSetCookie(r: LightMyRequestResponse): string | undefined {
  const sc = r.headers['set-cookie'];
  const list = Array.isArray(sc) ? sc : sc ? [sc] : [];
  return list.find((c) => /^catraca_session=[^;]/.test(c));
}
const tokenOf = (r: LightMyRequestResponse) => /^catraca_session=([^;]*)/.exec(sessionSetCookie(r) ?? '')?.[1] ?? '';
const count = async (sql: string, params: unknown[] = []) =>
  (await t.pool.query(`select count(*)::int as n from ${sql}`, params)).rows[0].n as number;

describe('cadastro', () => {
  test('válido: 302, cookie com atributos, participant, hash scrypt, sessão gravada por sha256', async () => {
    const r = await form('/cadastro', { name: ' Ana Teste ', email: ' Ana.X@Exemplo.TEST ', password: 'senha123' });
    expect(r.statusCode).toBe(302);
    expect(r.headers.location).toBe('/');
    const sc = sessionSetCookie(r)!;
    expect(sc).toMatch(/HttpOnly/i);
    expect(sc).toMatch(/SameSite=Lax/i);
    expect(sc).toMatch(/Path=\//);
    expect(sc).toMatch(/Max-Age=604800/);
    expect(sc).not.toMatch(/Secure/i);
    const u = await t.pool.query(`select id, role, name, password_hash from users where email = 'ana.x@exemplo.test'`);
    expect(u.rows[0]).toMatchObject({ role: 'participant', name: 'Ana Teste' });
    expect(u.rows[0].password_hash).toMatch(/^scrypt\$/);
    expect(u.rows[0].password_hash).not.toContain('senha123');
    expect(await count('sessions where id = $1 and user_id = $2', [sha256Hex(tokenOf(r)), u.rows[0].id])).toBe(1);
    const home = await app.inject({ method: 'GET', url: '/', cookies: { [SESSION_COOKIE]: tokenOf(r) } });
    expect(home.body).toContain('Ana Teste');
    expect(home.body).toContain('action="/sair"');
  });

  test('GET /cadastro: formulário com campos e next seguro só quando seguro', async () => {
    const r = await app.inject({ method: 'GET', url: '/cadastro?next=%2Forganizador' });
    expect(r.statusCode).toBe(200);
    expect(r.headers['cache-control']).toBe('no-store');
    for (const n of ['name', 'email', 'password']) expect(r.body).toContain(`name="${n}"`);
    expect(r.body).toContain('<input type="hidden" name="next" value="/organizador">');
    const bad = await app.inject({ method: 'GET', url: '/cadastro?next=%2F%2Fexemplo.com' });
    expect(bad.body).not.toContain('name="next"');
  });

  test('e-mail repetido (maiúsculas e espaços, inclusive da seed): 422, mensagem, sem conta nem sessão', async () => {
    await form('/cadastro', { name: 'Dup', email: 'dup@exemplo.test', password: 'senha-dup-1' });
    const n0 = await count('users');
    const s0 = await count('sessions');
    for (const email of [' DUP@Exemplo.test ', 'participante@catraca.test']) {
      const r = await form('/cadastro', { name: 'Outra Pessoa', email, password: 'outrasenha1' });
      expect(r.statusCode).toBe(422);
      expect(r.body).toContain(ACCOUNT_TEXT.emailTaken);
      expect(r.body).not.toContain('outrasenha1');
      expect(sessionSetCookie(r)).toBeUndefined();
    }
    expect(await count('users')).toBe(n0);
    expect(await count('sessions')).toBe(s0);
    const seed = await t.pool.query(`select name, role from users where email = 'participante@catraca.test'`);
    expect(seed.rows[0]).toEqual({ name: 'Participante', role: 'participant' });
  });

  test.each([
    ['Ana', 'ana exemplo@x.test', 'senha123', ACCOUNT_TEXT.invalidEmail],
    ['Ana', '@exemplo.test', 'senha123', ACCOUNT_TEXT.invalidEmail],
    ['Ana', 'ana@@x.test', 'senha123', ACCOUNT_TEXT.invalidEmail],
    ['Curta', 'curta@exemplo.test', '1234567', ACCOUNT_TEXT.shortPassword],
    ['Vazia', 'vazia@exemplo.test', '', ACCOUNT_TEXT.shortPassword],
    ['   ', 'semnome@exemplo.test', 'senha123', ACCOUNT_TEXT.nameRequired],
  ])('inválido (%j, %j, %j): 422 com mensagem, nada gravado', async (name, email, password, msg) => {
    const n0 = await count('users');
    const r = await form('/cadastro', { name, email, password });
    expect(r.statusCode).toBe(422);
    expect(r.body).toContain(`<p class="erro">${msg}</p>`);
    if (password) expect(r.body).not.toContain(password);
    expect(sessionSetCookie(r)).toBeUndefined();
    expect(await count('users')).toBe(n0);
  });

  test('nome e e-mail preservados no formulário de erro', async () => {
    const r = await form('/cadastro', { name: 'Ana <b>', email: 'ana@x.test', password: '1' });
    expect(r.body).toContain('value="Ana &lt;b&gt;"');
    expect(r.body).toContain('value="ana@x.test"');
  });

  test('role forjado no formulário e no JSON é ignorado', async () => {
    const o0 = await count(`users where role = 'organizer'`);
    const r = await form('/cadastro', {
      name: 'Forja', email: 'forja1@exemplo.test', password: 'senha1234', role: 'organizer', papel: 'organizador',
      isOrganizer: 'true',
    });
    expect(r.statusCode).toBe(302);
    const j = await app.inject({
      method: 'POST', url: '/cadastro',
      payload: { name: 'Forja Json', email: 'forja2@exemplo.test', password: 'senha1234', role: 'organizer' },
    });
    expect(j.statusCode).toBe(302);
    const roles = await t.pool.query(
      `select role from users where email in ('forja1@exemplo.test', 'forja2@exemplo.test')`,
    );
    expect(roles.rows).toEqual([{ role: 'participant' }, { role: 'participant' }]);
    expect(await count(`users where role = 'organizer'`)).toBe(o0);
    const p = await app.inject({ method: 'GET', url: '/organizador', cookies: { [SESSION_COOKIE]: tokenOf(r) } });
    expect(p.statusCode).toBe(403);
  });

  test('JSON malformado não dá 5xx', async () => {
    const r = await app.inject({
      method: 'POST', url: '/cadastro', headers: { 'content-type': 'application/json' }, payload: '{x',
    });
    expect(r.statusCode).toBeGreaterThanOrEqual(400);
    expect(r.statusCode).toBeLessThan(500);
  });

  test('cadastro simultâneo de 5 requisições com o mesmo e-mail cria exatamente 1 conta', async () => {
    const rs = await Promise.all(
      Array.from({ length: 5 }, (_, i) => form('/cadastro', { name: `P${i}`, email: 'corrida@exemplo.test', password: 'senha1234' })),
    );
    expect(rs.map((r) => r.statusCode).sort()).toEqual([302, 422, 422, 422, 422]);
    expect(await count(`users where email = 'corrida@exemplo.test'`)).toBe(1);
  });

  test('cadastro com next seguro vai para o next; inseguro vai para /', async () => {
    const a = await form('/cadastro', { name: 'N', email: 'n1@exemplo.test', password: 'senha1234', next: '/?veio=cadastro' });
    expect(a.headers.location).toBe('/?veio=cadastro');
    const b = await form('/cadastro', { name: 'N', email: 'n2@exemplo.test', password: 'senha1234', next: '//exemplo.com/' });
    expect(b.headers.location).toBe('/');
  });
});

describe('login', () => {
  test('três contas da seed entram (depois de runSeed duas vezes) com destino por papel', async () => {
    await runSeed(t.db, env);
    for (const u of SEED_USERS) {
      const r = await form('/entrar', { email: u.email, password: u.password });
      expect(r.statusCode).toBe(302);
      expect(r.headers.location).toBe(u.role === 'organizer' ? '/organizador' : '/');
      expect(sessionSetCookie(r)).toBeDefined();
      const page = await app.inject({ method: 'GET', url: '/organizador', cookies: { [SESSION_COOKIE]: tokenOf(r) } });
      expect(page.statusCode).toBe(u.role === 'organizer' ? 200 : 403);
    }
  });

  test('e-mail com maiúsculas e espaços entra', async () => {
    const r = await form('/entrar', { email: ' ORG.A@CATRACA.TEST ', password: 'organizador-a-123' });
    expect(r.statusCode).toBe(302);
  });

  test('next seguro respeitado; inseguro ignorado', async () => {
    const ok = await form('/entrar', { email: 'org.b@catraca.test', password: 'organizador-b-123', next: '/?x=1' });
    expect(ok.headers.location).toBe('/?x=1');
    for (const next of ['https://exemplo.com/', '//exemplo.com/', '/\\exemplo.com/', 'javascript:alert(1)']) {
      const r = await form('/entrar', { email: 'org.a@catraca.test', password: 'organizador-a-123', next });
      expect(r.statusCode).toBe(302);
      expect(r.headers.location).toBe('/organizador');
    }
  });

  test('GET /entrar?next=… leva o next no hidden e no link de cadastro', async () => {
    const r = await app.inject({ method: 'GET', url: '/entrar?next=%2Forganizador' });
    expect(r.statusCode).toBe(200);
    expect(r.body).toContain('<input type="hidden" name="next" value="/organizador">');
    expect(r.body).toContain('href="/cadastro?next=%2Forganizador"');
  });

  test('inválido: 401, mesma mensagem, mesmo HTML tirando o e-mail, sem cookie nem sessão', async () => {
    const s0 = await count('sessions');
    const a = await form('/entrar', { email: 'org.a@catraca.test', password: 'errada-123' });
    const b = await form('/entrar', { email: 'ninguem@exemplo.test', password: 'organizador-a-123' });
    const c = await form('/entrar', { email: 'org.a@catraca.test', password: 'ORGANIZADOR-A-123' });
    const d = await form('/entrar', { email: '', password: '' });
    for (const r of [a, b, c, d]) {
      expect(r.statusCode).toBe(401);
      expect(r.body).toContain(`<p class="erro">${TEXT.invalidLogin}</p>`);
      expect(r.body).toContain('action="/entrar"');
      expect(sessionSetCookie(r)).toBeUndefined();
    }
    expect(a.body.replaceAll('org.a@catraca.test', '')).toBe(b.body.replaceAll('ninguem@exemplo.test', ''));
    expect(await count('sessions')).toBe(s0);
  });

  test('login com sessão aberta apaga a anterior', async () => {
    const first = await form('/entrar', { email: 'org.a@catraca.test', password: 'organizador-a-123' });
    const old = tokenOf(first);
    const second = await form('/entrar', { email: 'org.b@catraca.test', password: 'organizador-b-123' }, old);
    expect(second.statusCode).toBe(302);
    expect(await count('sessions where id = $1', [sha256Hex(old)])).toBe(0);
    expect(await count('sessions where id = $1', [sha256Hex(tokenOf(second))])).toBe(1);
  });
});

describe('logout', () => {
  test('apaga a linha, expira o cookie e o token antigo vira visitante', async () => {
    const login = await form('/entrar', { email: 'participante@catraca.test', password: 'participante-123' });
    const tk = tokenOf(login);
    const r = await app.inject({ method: 'POST', url: '/sair', cookies: { [SESSION_COOKIE]: tk } });
    expect(r.statusCode).toBe(302);
    expect(r.headers.location).toBe('/');
    const sc = ([] as string[]).concat(r.headers['set-cookie'] ?? []).find((c) => c.startsWith('catraca_session='));
    expect(sc).toMatch(/^catraca_session=;/);
    expect(sc).toMatch(/Expires=Thu, 01 Jan 1970|Max-Age=0/i);
    expect(await count('sessions where id = $1', [sha256Hex(tk)])).toBe(0);
    const after = await app.inject({ method: 'GET', url: '/organizador', cookies: { [SESSION_COOKIE]: tk } });
    expect(after.statusCode).toBe(302);
    expect(after.headers.location).toBe('/entrar?next=%2Forganizador');
  });

  test('sem sessão também responde 302 /', async () => {
    const r = await app.inject({ method: 'POST', url: '/sair' });
    expect(r.statusCode).toBe(302);
    expect(r.headers.location).toBe('/');
  });
});
