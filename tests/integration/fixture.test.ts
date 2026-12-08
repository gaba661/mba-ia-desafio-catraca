import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { loadEnv } from '../../src/config/env.js';
import { runSeed } from '../../src/db/seed.js';
import { runFixture } from '../../src/cli/fixture-commands.js';
import { openTestDb, truncateAll } from '../helpers/db.js';

const t = openTestDb();
beforeAll(async () => {
  await truncateAll(t.pool);
  await runSeed(t.db, loadEnv());
});
afterAll(() => t.close());

const count = async () => (await t.pool.query('select count(*)::int as n from events')).rows[0].n as number;
const lastJson = (s: string) => JSON.parse(s.trim().split('\n').pop()!);

describe('fixture event', () => {
  test('publicado com organizador explícito', async () => {
    const r = await runFixture(t.db, ['event', '--organizer', 'org.a@catraca.test', '--capacity', '2', '--price-cents', '10000', '--status', 'published']);
    expect(r.code).toBe(0);
    const j = lastJson(r.stdout);
    expect(j).toMatchObject({ status: 'published', capacity: 2, priceCents: 10000, organizerEmail: 'org.a@catraca.test', venue: 'Local de teste' });
    expect(j.id).toMatch(/^evt_[a-z2-7]{12}$/);
    expect(j.startsAt).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:00:00-03:00$/);
    expect(j.name).toMatch(/^Fixture .{8}$/);
    const row = (await t.pool.query(
      `select e.status, e.capacity, e.price_cents, e.occupied, u.email, e.starts_at > now() as fut,
              e.published_at is not null as pub, e.cancelled_at is null as notcanc
       from events e join users u on u.id = e.organizer_id where e.id = $1`, [j.id],
    )).rows[0];
    expect(row).toEqual({ status: 'published', capacity: 2, price_cents: 10000, occupied: 0, email: 'org.a@catraca.test', fut: true, pub: true, notcanc: true });
  });

  test('sem --organizer usa org.a; rascunho sem published_at', async () => {
    const r = await runFixture(t.db, ['event', '--capacity', '1', '--price-cents', '500', '--status', 'draft', '--name', 'Meu', '--venue', 'Bar']);
    expect(r.code).toBe(0);
    const j = lastJson(r.stdout);
    expect(j).toMatchObject({ organizerEmail: 'org.a@catraca.test', status: 'draft', name: 'Meu', venue: 'Bar' });
    const row = (await t.pool.query('select published_at is null as p from events where id = $1', [j.id])).rows[0];
    expect(row.p).toBe(true);
  });

  test('cancelado: occupied 0, published_at e cancelled_at preenchidos', async () => {
    const r = await runFixture(t.db, ['event', '--organizer', 'org.b@catraca.test', '--capacity', '2', '--price-cents', '100', '--status', 'cancelled', '--starts-at', '2099-01-01T10:00:00-03:00']);
    expect(r.code).toBe(0);
    const j = lastJson(r.stdout);
    expect(j.startsAt).toBe('2099-01-01T10:00:00-03:00');
    const row = (await t.pool.query(
      'select status, occupied, published_at is not null as p, cancelled_at is not null as c from events where id = $1', [j.id],
    )).rows[0];
    expect(row).toEqual({ status: 'cancelled', occupied: 0, p: true, c: true });
  });

  test.each([
    [['--capacity', '0', '--price-cents', '100', '--status', 'published']],
    [['--capacity', '1.5', '--price-cents', '100', '--status', 'published']],
    [['--capacity', '-1', '--price-cents', '100', '--status', 'published']],
    [['--capacity', '2', '--price-cents', '0', '--status', 'published']],
    [['--capacity', '2', '--price-cents', '100', '--status', 'foo']],
    [['--capacity', '2', '--price-cents', '100']],
    [['--organizer', 'participante@catraca.test', '--capacity', '2', '--price-cents', '100', '--status', 'published']],
    [['--organizer', 'ninguem@catraca.test', '--capacity', '2', '--price-cents', '100', '--status', 'published']],
    [['--capacity', '2', '--price-cents', '100', '--status', 'published', '--starts-at', '2020-01-01T10:00:00-03:00']],
    [['--capacity', '2', '--price-cents', '100', '--status', 'published', '--starts-at', 'amanhã']],
    [['--capacity', '2', '--price-cents', '100', '--status', 'published', '--foo', 'x']],
  ])('argumentos inválidos %j: código ≠ 0, stderr, nada gravado', async (args) => {
    const n0 = await count();
    const r = await runFixture(t.db, ['event', ...args]);
    expect(r.code).not.toBe(0);
    expect(r.stderr).not.toBe('');
    expect(await count()).toBe(n0);
  });

  test('subcomando desconhecido ou vazio', async () => {
    expect((await runFixture(t.db, ['foo'])).code).toBe(2);
    expect((await runFixture(t.db, [])).code).toBe(2);
  });
});

describe('fixture cancel-event', () => {
  const make = async (status: string) =>
    lastJson((await runFixture(t.db, ['event', '--capacity', '3', '--price-cents', '2000', '--status', status])).stdout).id as string;

  test('publicado → cancelled, changed true; repetido → changed false', async () => {
    const id = await make('published');
    const r1 = await runFixture(t.db, ['cancel-event', id]);
    expect(r1.code).toBe(0);
    expect(r1.stdout).toBe(JSON.stringify({ id, status: 'cancelled', changed: true }));
    const row = (await t.pool.query('select status, occupied, cancelled_at is not null as c from events where id = $1', [id])).rows[0];
    expect(row).toEqual({ status: 'cancelled', occupied: 0, c: true });
    const r2 = await runFixture(t.db, ['cancel-event', id]);
    expect(r2.code).toBe(0);
    expect(lastJson(r2.stdout)).toEqual({ id, status: 'cancelled', changed: false });
  });

  test('rascunho não muda', async () => {
    const id = await make('draft');
    const r = await runFixture(t.db, ['cancel-event', id]);
    expect(r.code).toBe(0);
    expect(lastJson(r.stdout)).toEqual({ id, status: 'draft', changed: false });
    const row = (await t.pool.query('select status, published_at is null as p from events where id = $1', [id])).rows[0];
    expect(row).toEqual({ status: 'draft', p: true });
  });

  test('inexistente → código 1 e event_not_found', async () => {
    const r = await runFixture(t.db, ['cancel-event', 'evt_aaaaaaaaaaaa']);
    expect(r.code).toBe(1);
    expect(lastJson(r.stdout)).toEqual({ error: 'event_not_found' });
  });

  test('sem id → erro de argumento', async () => {
    expect((await runFixture(t.db, ['cancel-event'])).code).toBe(2);
  });
});
