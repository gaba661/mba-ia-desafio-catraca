#!/usr/bin/env node
// npm run down — derruba o produto e o projeto de gates (containers, volumes, rede) e confere que nada
// sobrou e que a porta do produto não responde.
import net from 'node:net';
import {
  composeConfig, composeInherit, dockerOk, gatesArgs, livePort, projectContainers, projectName, publishedPort,
} from './lib/compose.mjs';
import { repoRoot, run } from './lib/common.mjs';

const root = repoRoot();
process.chdir(root);

if (!dockerOk()) {
  process.stderr.write('Docker não está rodando (docker info falhou).\n');
  process.exit(1);
}

const project = projectName(root);
const gates = `${project}-gates`;
// Porta real lida antes de derrubar (com CATRACA_PORT=0 a configuração não diz a porta).
let port = livePort(root);
if (!port) {
  const p = publishedPort(composeConfig(root));
  port = p && p !== 0 ? p : null;
}

const quiet = { stdio: ['ignore', 'ignore', 'inherit'] };
const c1 = composeInherit(['down', '-v', '--remove-orphans', '--timeout', '10'], quiet);
const c2 = composeInherit([...gatesArgs(root, project), 'down', '-v', '--remove-orphans', '--timeout', '5'], quiet);

function leftovers(kind, proj) {
  const args = kind === 'container'
    ? ['ps', '-a', '--filter', `label=com.docker.compose.project=${proj}`, '--format', '{{.Names}}']
    : [kind, 'ls', '--filter', `label=com.docker.compose.project=${proj}`, '--format', '{{.Name}}'];
  return run('docker', args).stdout.split('\n').filter(Boolean).map((n) => `${kind} ${n}`);
}

function portAnswers(p) {
  return new Promise((resolve) => {
    const s = net.connect({ host: '127.0.0.1', port: p });
    const done = (v) => { s.destroy(); resolve(v); };
    s.setTimeout(2000, () => done(false));
    s.once('connect', () => done(true));
    s.once('error', () => done(false));
  });
}

const left = [project, gates].flatMap((p) => [
  ...projectContainers(p).map((l) => `container ${l}`),
  ...leftovers('volume', p),
  ...leftovers('network', p),
]);
const answering = port ? await portAnswers(port) : false;

if (left.length || answering || c1 !== 0 || c2 !== 0) {
  process.stderr.write('down: sobrou algo:\n');
  for (const l of left) process.stderr.write(`  - ${l}\n`);
  if (answering) process.stderr.write(`  - porta ${port} ainda responde\n`);
  if (c1 !== 0) process.stderr.write(`  - docker compose down (produto) saiu com ${c1}\n`);
  if (c2 !== 0) process.stderr.write(`  - docker compose down (gates) saiu com ${c2}\n`);
  process.exit(1);
}
console.log(`down ok: nenhum container de ${project} nem ${gates}; ${port ? `porta ${port} sem resposta` : 'porta não conferida (nenhuma porta fixa nem app de pé)'}`);
