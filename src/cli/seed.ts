// node dist/cli/seed.js (npm run seed no host chama isto dentro do container do app).
import { loadEnvOrExit } from '../config/env.js';
import { createDb, createPool } from '../db/client.js';
import { withStartupLock } from '../db/migrate.js';
import { runSeed } from '../db/seed.js';

const env = loadEnvOrExit();
const pool = createPool(env, 2);
try {
  const r = await withStartupLock(pool, () => runSeed(createDb(pool), env));
  process.stdout.write(`seed ok: ${r.users} contas, ${r.partnerKeys} chave de parceiro\n`);
  process.exitCode = 0;
} catch (e) {
  process.stderr.write(`seed falhou: ${e instanceof Error ? e.message : String(e)}\n`);
  process.exitCode = 1;
} finally {
  await pool.end();
}
