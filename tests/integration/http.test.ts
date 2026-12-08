import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { loadEnv } from '../../src/config/env.js';
import { createDb, createPool } from '../../src/db/client.js';
import { buildApp } from '../../src/http/app.js';
import { openTestDb } from '../helpers/db.js';

const env = loadEnv();
const t = openTestDb();
let app: FastifyInstance;
beforeAll(async () => {
  app = await buildApp({ db: t.db, env });
});
afterAll(async () => {
  await app.close();
  await t.close();
});

describe('http', () => {
  test('GET /health → 200 {"status":"ok"}', async () => {
    const r = await app.inject({ method: 'GET', url: '/health' });
    expect(r.statusCode).toBe(200);
    expect(r.body).toBe('{"status":"ok"}');
    expect(r.headers['cache-control']).toBe('no-store');
  });

  test('GET /health com banco fora → 503 {"status":"error"}', async () => {
    const pool = createPool({ DATABASE_URL: 'postgres://x:y@127.0.0.1:1/z' }, 1);
    const broken = await buildApp({ db: createDb(pool), env });
    try {
      const r = await broken.inject({ method: 'GET', url: '/health' });
      expect(r.statusCode).toBe(503);
      expect(r.json()).toEqual({ status: 'error' });
    } finally {
      await broken.close();
      await pool.end();
    }
  });

  test('GET / → HTML dinâmico com o layout', async () => {
    const r = await app.inject({ method: 'GET', url: '/' });
    expect(r.statusCode).toBe(200);
    expect(r.headers['content-type']).toMatch(/^text\/html; charset=utf-8/);
    expect(r.headers['cache-control']).toBe('no-store');
    expect(r.body).toContain('<!doctype html>');
    expect(r.body).toContain('Catraca');
  });

  test('rota desconhecida → 404', async () => {
    const r = await app.inject({ method: 'GET', url: '/nao-existe' });
    expect(r.statusCode).toBe(404);
  });
});
