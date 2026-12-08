// node dist/cli/fixture.js <subcomando> … (npm run fixture no host chama isto dentro do container do app).
import { loadEnvOrExit } from '../config/env.js';
import { createDb, createPool } from '../db/client.js';
import { runFixture } from './fixture-commands.js';

const env = loadEnvOrExit();
const pool = createPool(env, 2);
try {
  const r = await runFixture(createDb(pool), process.argv.slice(2));
  if (r.stdout) process.stdout.write(r.stdout.endsWith('\n') ? r.stdout : `${r.stdout}\n`);
  if (r.stderr) process.stderr.write(r.stderr.endsWith('\n') ? r.stderr : `${r.stderr}\n`);
  process.exitCode = r.code;
} catch (e) {
  process.stderr.write(`fixture falhou: ${e instanceof Error ? e.message : String(e)}\n`);
  process.exitCode = 1;
} finally {
  await pool.end();
}
