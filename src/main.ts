// Processo do app: trava → migration → seed → HTTP → worker. Desliga limpo em SIGTERM/SIGINT.
import { setTimeout as sleep } from 'node:timers/promises';
import type pg from 'pg';
import { loadEnvOrExit } from './config/env.js';
import { createDb, createPool } from './db/client.js';
import { migrate, withStartupLock } from './db/migrate.js';
import { runSeed } from './db/seed.js';
import { buildApp } from './http/app.js';
import { startGatewayWorker } from './sales/gateway-worker.js';

async function waitForDb(pool: pg.Pool, attempts = 30): Promise<void> {
  for (let i = 1; ; i++) {
    try {
      await pool.query('select 1');
      return;
    } catch (e) {
      if (i >= attempts) throw e;
      await sleep(1000);
    }
  }
}

async function main(): Promise<void> {
  const env = loadEnvOrExit();
  const pool = createPool(env);
  const db = createDb(pool);

  await waitForDb(pool);
  const seeded = await withStartupLock(pool, async () => {
    await migrate(db);
    return runSeed(db, env);
  });

  const app = await buildApp({ db, env, logger: { level: env.NODE_ENV === 'test' ? 'warn' : 'info' } });
  app.log.info(`migration aplicada; seed ok: ${seeded.users} contas, ${seeded.partnerKeys} chave de parceiro`);
  await app.listen({ port: env.PORT, host: env.HOST });
  const worker = env.WORKER_ENABLED ? startGatewayWorker(db) : null;

  let closing = false;
  const shutdown = async (signal: string) => {
    if (closing) return;
    closing = true;
    app.log.info(`${signal}: encerrando`);
    try {
      await worker?.stop();
      await app.close();
      await pool.end();
    } finally {
      process.exit(0);
    }
  };
  process.on('SIGTERM', () => void shutdown('SIGTERM'));
  process.on('SIGINT', () => void shutdown('SIGINT'));
}

main().catch((e: unknown) => {
  process.stderr.write(`falha na subida: ${e instanceof Error ? e.stack ?? e.message : String(e)}\n`);
  process.exit(1);
});
