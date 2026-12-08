#!/usr/bin/env node
// Worktrees das waves paralelas, cada um com projeto compose e porta próprios.
//   npm run worktree -- add Fxx --slot N [--base-port 27000] [--dir <pasta>]
//   npm run worktree -- remove Fxx [--dir <pasta>] [--force]
//   npm run worktree -- list
// Pasta padrão: ../wt relativo à raiz do repositório principal. O .env escrito no worktree fica fora
// do git (.gitignore e .git/info/exclude). Override de sub-rede do Docker é ajuste local, escrito à parte.
import fs from 'node:fs';
import path from 'node:path';
import {
  assertFeature, die, featureFolder, git, gitTry, mainRepoRoot, parseArgs, slugFromFolder,
} from './lib/common.mjs';

const { pos, flags } = parseArgs(process.argv.slice(2), ['slot', 'base-port', 'dir']);
const [cmd, fidArg] = pos;
const main = mainRepoRoot();
const baseDir = path.resolve(main, flags.dir ? String(flags.dir) : '../wt');

function usage() {
  die('uso: npm run worktree -- add Fxx --slot N [--base-port 27000] [--dir <pasta>] | remove Fxx [--dir <pasta>] [--force] | list', 2);
}

function branchExists(b) {
  return gitTry(['show-ref', '--verify', '--quiet', `refs/heads/${b}`], { cwd: main }).code === 0;
}

function readEnv(dir) {
  const f = path.join(dir, '.env');
  if (!fs.existsSync(f)) return {};
  return Object.fromEntries(fs.readFileSync(f, 'utf8').split('\n')
    .map((l) => l.match(/^\s*([A-Z_][A-Z0-9_]*)=(.*)$/)).filter(Boolean).map((m) => [m[1], m[2]]));
}

if (cmd === 'add') {
  const fid = assertFeature(fidArg);
  if (flags.slot === undefined || !/^\d+$/.test(String(flags.slot))) die('--slot N é obrigatório (inteiro; 0 é o repositório principal)');
  const slot = Number(flags.slot);
  if (slot === 0) die('slot 0 é o repositório principal; use 1, 2 ou 3');
  const basePort = Number(flags['base-port'] ?? 27000);
  if (!Number.isInteger(basePort) || basePort < 1024) die(`--base-port inválido: ${flags['base-port']}`);
  const port = basePort + 10 * slot;
  if (port > 65535) die(`porta fora do intervalo: ${port}`);

  const folder = featureFolder(main, fid, { mustExist: false });
  const branch = `feat/${fid}-${slugFromFolder(folder, fid)}`;
  const dir = path.join(baseDir, fid);
  if (fs.existsSync(dir)) die(`já existe: ${dir}`);
  fs.mkdirSync(baseDir, { recursive: true });

  const args = branchExists(branch) ? ['worktree', 'add', dir, branch] : ['worktree', 'add', dir, '-b', branch];
  git(args, { cwd: main });
  const project = `catraca-${fid.toLowerCase()}`;
  fs.writeFileSync(path.join(dir, '.env'), `COMPOSE_PROJECT_NAME=${project}\nCATRACA_PORT=${port}\n`);
  fs.mkdirSync(path.join(dir, '.runs', fid), { recursive: true });
  console.log(JSON.stringify({ feature: fid, dir, branch, compose_project: project, port, slot }));
} else if (cmd === 'remove') {
  const fid = assertFeature(fidArg);
  const dir = path.join(baseDir, fid);
  if (!fs.existsSync(dir)) die(`não existe: ${dir}`);
  process.stderr.write(`lembrete: rode "npm run down" em ${dir} antes de remover, se o ambiente estiver de pé\n`);
  const r = gitTry(['worktree', 'remove', ...(flags.force ? ['--force'] : []), dir], { cwd: main });
  if (r.code !== 0) die(`git worktree remove falhou: ${r.stderr.trim()} (use --force para descartar alterações)`);
  console.log(JSON.stringify({ feature: fid, removed: dir, note: 'a branch foi mantida' }));
} else if (cmd === 'list') {
  const out = git(['worktree', 'list', '--porcelain'], { cwd: main });
  const rows = [];
  let cur = null;
  for (const line of out.split('\n')) {
    if (line.startsWith('worktree ')) { cur = { dir: line.slice(9), branch: '' }; rows.push(cur); }
    else if (line.startsWith('branch ') && cur) cur.branch = line.slice(7).replace('refs/heads/', '');
    else if (line === 'detached' && cur) cur.branch = '(HEAD destacado)';
  }
  for (const r of rows) {
    const env = readEnv(r.dir);
    console.log([r.dir, r.branch, env.COMPOSE_PROJECT_NAME ?? '-', env.CATRACA_PORT ?? '-'].join('\t'));
  }
} else {
  usage();
}
