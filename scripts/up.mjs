#!/usr/bin/env node
// npm run up — sobe o produto (db + app), espera /health e imprime endereços, credenciais e chave.
// Idempotente: com o ambiente de pé, termina com a mesma saída e código 0.
import { setTimeout as sleep } from 'node:timers/promises';
import { compose, dockerOk, livePort, projectName } from './lib/compose.mjs';
import { repoRoot } from './lib/common.mjs';

// Iguais ao README (seção Credenciais) e a src/db/seed.ts.
const KEY = 'pk_catraca_demo_7f3a9c2e51d84b06';
const ACCOUNTS = [
  ['Organizador A', 'org.a@catraca.test', 'organizador-a-123'],
  ['Organizador B', 'org.b@catraca.test', 'organizador-b-123'],
  ['Participante ', 'participante@catraca.test', 'participante-123'],
];
const HEALTH_TIMEOUT_S = 180;

const root = repoRoot();
process.chdir(root);

function fail(msg, { logs = true } = {}) {
  if (logs) {
    process.stderr.write('\n--- docker compose logs --tail 60 ---\n');
    const l = compose(['logs', '--no-color', '--tail', '60']);
    process.stderr.write(l.stdout + l.stderr);
  }
  process.stderr.write(`\nup: ${msg}\n`);
  process.exit(1);
}

if (!dockerOk()) {
  process.stderr.write('Docker não está rodando (docker info falhou). Inicie o Docker e rode npm run up de novo.\n');
  process.exit(1);
}

const project = projectName(root);
process.stderr.write(`up: subindo o projeto ${project} (a primeira subida constrói a imagem e demora mais)\n`);
const r = compose(['up', '-d', '--build', '--remove-orphans'], { stdio: ['ignore', 'inherit', 'pipe'] });
process.stderr.write(r.stderr);
if (r.code !== 0) {
  const busy = /port is already allocated|address already in use|bind.*failed/i.test(r.stderr);
  fail(busy
    ? 'porta do produto ocupada. Use outra: CATRACA_PORT=4310 npm run up'
    : `docker compose up falhou (código ${r.code})`, { logs: !busy });
}

const port = livePort(root);
if (!port) fail('não foi possível descobrir a porta publicada do app (docker compose port app 3000)');

const deadline = Date.now() + HEALTH_TIMEOUT_S * 1000;
let healthy = false;
while (Date.now() < deadline) {
  try {
    const res = await fetch(`http://127.0.0.1:${port}/health`, { signal: AbortSignal.timeout(2000) });
    if (res.ok) { healthy = true; break; }
  } catch { /* ainda subindo */ }
  const st = compose(['ps', '-a', '--format', '{{.Service}} {{.State}}', 'app']).stdout;
  if (/\b(exited|dead)\b/.test(st)) fail('o container do app parou durante a subida');
  await sleep(1000);
}
if (!healthy) fail(`/health não respondeu 200 em ${HEALTH_TIMEOUT_S} s (porta ${port})`);

const url = `http://localhost:${port}`;
console.log(`Catraca de pé (projeto ${project})`);
console.log(`WEB=${url}`);
console.log(`API=${url}`);
console.log(`PROJECT=${project}`);
console.log(`KEY=${KEY}`);
console.log('Contas da seed (README, Credenciais):');
for (const [name, email, pw] of ACCOUNTS) console.log(`  ${name}  ${email} / ${pw}`);
