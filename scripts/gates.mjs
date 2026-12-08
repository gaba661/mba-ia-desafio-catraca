#!/usr/bin/env node
// npm run gates [-- --only <gate>[,<gate>…]]
// Ordem: artifacts (host) → lint, typecheck, unit, integration, concurrency (container de gates).
// Para no primeiro erro. O projeto de gates (<projeto>-gates) é derrubado sempre.
import { gatesArgs, composeInherit, spawnTee } from './lib/compose.mjs';
import { repoRoot, run } from './lib/common.mjs';

export const GATES = ['artifacts', 'lint', 'typecheck', 'unit', 'integration', 'concurrency'];
const CONTAINER_GATES = GATES.slice(1);

function parseOnly(argv) {
  const sel = [];
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--only') {
      if (i + 1 >= argv.length) usage('--only exige um valor');
      sel.push(...argv[++i].split(','));
    } else if (a.startsWith('--only=')) sel.push(...a.slice(7).split(','));
    else usage(`argumento desconhecido: ${a}`);
  }
  return sel.map((s) => s.trim()).filter(Boolean);
}

function usage(msg) {
  process.stderr.write(`gates: ${msg}\ngates válidos: ${GATES.join(', ')}\nuso: npm run gates [-- --only <gate>[,<gate>…]]\n`);
  process.exit(2);
}

const root = repoRoot();
process.chdir(root);

const only = parseOnly(process.argv.slice(2));
const unknown = only.filter((g) => !GATES.includes(g));
if (unknown.length) usage(`gate desconhecido: ${unknown.join(', ')}`);
const selected = only.length ? GATES.filter((g) => only.includes(g)) : GATES;

function failed(name) {
  console.log(`gates: falhou em ${name}`);
  process.exit(1);
}

if (selected.includes('artifacts')) {
  console.log('==> gate artifacts');
  const r = run('node', ['scripts/check-artifacts.mjs'], { stdio: ['ignore', 'inherit', 'inherit'] });
  if (r.code !== 0) failed('artifacts');
  console.log('<== gate artifacts: ok');
}

const inner = selected.filter((g) => CONTAINER_GATES.includes(g));
if (inner.length) {
  const gargs = gatesArgs(root);
  let downDone = false;
  const down = () => {
    if (downDone) return;
    downDone = true;
    composeInherit([...gargs, 'down', '-v', '--remove-orphans', '--timeout', '5'], { stdio: ['ignore', 'ignore', 'inherit'] });
  };
  for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => { down(); process.exit(130); });

  let failure = null;
  try {
    console.log(`gates: construindo a imagem de gates (${gargs[1]})`);
    const b = composeInherit([...gargs, 'build', 'gates']);
    if (b !== 0) failure = `${inner[0]} (build da imagem de gates)`;
    else {
      const r = await spawnTee('docker', ['compose', ...gargs, 'run', '--rm', '-T', 'gates', 'npm', 'run', '-s', 'gates:inner', '--', '--only', inner.join(',')]);
      if (r.code !== 0) {
        const started = [...r.output.matchAll(/^==> gate (\S+)$/gm)].map((m) => m[1]);
        const passed = new Set([...r.output.matchAll(/^<== gate (\S+): ok$/gm)].map((m) => m[1]));
        failure = started.find((g) => !passed.has(g)) ?? inner.find((g) => !passed.has(g)) ?? inner[0];
      }
    }
  } finally {
    down();
  }
  if (failure) failed(failure);
}

console.log(`gates: ok (${selected.join(', ')})`);
