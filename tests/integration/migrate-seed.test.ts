import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { loadEnv } from '../../src/config/env.js';
import { migrate, withStartupLock } from '../../src/db/migrate.js';
import { runSeed, SEED_PARTNER_KEY, SEED_USERS } from '../../src/db/seed.js';
import { sha256Hex } from '../../src/domain/hash.js';
import { verifyPassword } from '../../src/domain/password.js';
import { openTestDb, truncateAll } from '../helpers/db.js';

const env = loadEnv();
const t = openTestDb();
beforeAll(() => truncateAll(t.pool));
afterAll(() => t.close());

describe('migration + seed', () => {
  test('migrate e runSeed duas vezes sem erro, sem duplicar', async () => {
    for (let i = 0; i < 2; i++) {
      await withStartupLock(t.pool, async () => {
        await migrate(t.db);
        expect(await runSeed(t.db, env)).toEqual({ users: 3, partnerKeys: 1 });
      });
    }
    const u = await t.pool.query('select count(*)::int as n, count(distinct email)::int as d from users');
    expect(u.rows[0]).toEqual({ n: 3, d: 3 });
    const k = await t.pool.query('select key_hash from partner_keys');
    expect(k.rows).toEqual([{ key_hash: sha256Hex(SEED_PARTNER_KEY.key) }]);
  });

  test('contas, papéis e senhas do README', async () => {
    const r = await t.pool.query('select email, role, name, password_hash from users order by email');
    expect(r.rows.map((x) => `${x.email}|${x.role}|${x.name}`)).toEqual([
      'org.a@catraca.test|organizer|Organizador A',
      'org.b@catraca.test|organizer|Organizador B',
      'participante@catraca.test|participant|Participante',
    ]);
    for (const u of SEED_USERS) {
      const row = r.rows.find((x) => x.email === u.email);
      expect(row.password_hash).toMatch(/^scrypt\$/);
      expect(row.password_hash).not.toContain(u.password);
      expect(await verifyPassword(u.password, row.password_hash)).toBe(true);
    }
  });

  test('seed restaura papel, nome e senha alterados e recria a chave apagada', async () => {
    const before = await t.pool.query(`select id from users where email = 'org.b@catraca.test'`);
    await t.pool.query(
      `update users set role = 'participant', name = 'x', password_hash = 'y' where email = 'org.b@catraca.test'`,
    );
    await t.pool.query('delete from partner_keys');
    await runSeed(t.db, env);
    const r = await t.pool.query(`select id, role, name, password_hash from users where email = 'org.b@catraca.test'`);
    expect(r.rows[0]).toMatchObject({ id: before.rows[0].id, role: 'organizer', name: 'Organizador B' });
    expect(await verifyPassword('organizador-b-123', r.rows[0].password_hash)).toBe(true);
    const k = await t.pool.query('select count(*)::int as n from partner_keys');
    expect(k.rows[0].n).toBe(1);
  });
});
