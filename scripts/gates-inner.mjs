#!/usr/bin/env node
// Roda dentro do container de gates (npm run gates:inner [-- --only a,b]). Para no primeiro erro.
import { spawnSync } from 'node:child_process';

const STEPS = {
  lint: ['npm', ['run', '-s', 'lint']],
  typecheck: ['npm', ['run', '-s', 'typecheck']],
  unit: ['npx', ['vitest', 'run', '--project', 'unit']],
  integration: ['npx', ['vitest', 'run', '--project', 'integration']],
  concurrency: ['npx', ['vitest', 'run', '--project', 'concurrency']],
};
const ORDER = Object.keys(STEPS);

const argv = process.argv.slice(2);
let only = ORDER;
const i = argv.indexOf('--only');
if (i >= 0) only = (argv[i + 1] ?? '').split(',').map((s) => s.trim()).filter(Boolean);
const unknown = only.filter((g) => !ORDER.includes(g));
if (unknown.length) {
  console.error(`gates-inner: gate desconhecido: ${unknown.join(', ')} (válidos: ${ORDER.join(', ')})`);
  process.exit(2);
}

for (const name of ORDER.filter((g) => only.includes(g))) {
  console.log(`==> gate ${name}`);
  const [cmd, args] = STEPS[name];
  const r = spawnSync(cmd, args, { stdio: 'inherit', env: { ...process.env, CI: 'true', FORCE_COLOR: '0', NO_COLOR: '1' } });
  if (r.status !== 0) {
    console.log(`gates-inner: falhou em ${name}`);
    process.exit(r.status || 1);
  }
  console.log(`<== gate ${name}: ok`);
}
