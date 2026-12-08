// Chamadas ao Docker Compose usadas pelos scripts do host. Só stdlib; Linux e macOS.
// O nome do projeto e a porta vêm do próprio Compose (`docker compose config`), que já aplica a precedência
// de COMPOSE_PROJECT_NAME do shell, `.env` e `name:`.
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { run } from './common.mjs';

export const GATES_FILE = 'compose.gates.yaml';
export const GATES_OVERRIDE = 'compose.gates.override.yaml';

/** `docker info` responde? */
export function dockerOk() {
  return run('docker', ['info', '--format', '{{.ServerVersion}}']).code === 0;
}

/** docker compose <args> com captura (não lança). */
export function compose(args, opts = {}) {
  return run('docker', ['compose', ...args], opts);
}

/** docker compose <args> com saída repassada ao terminal; devolve o código. */
export function composeInherit(args, opts = {}) {
  return run('docker', ['compose', ...args], { stdio: ['ignore', 'inherit', 'inherit'], ...opts }).code;
}

/** JSON de `docker compose config` do produto (ou null se falhar). */
export function composeConfig(cwd = process.cwd()) {
  const r = compose(['config', '--format', 'json'], { cwd });
  if (r.code !== 0) return null;
  try { return JSON.parse(r.stdout); } catch { return null; }
}

function dotenvValue(cwd, key) {
  try {
    const m = fs.readFileSync(path.join(cwd, '.env'), 'utf8').match(new RegExp(`^\\s*${key}\\s*=\\s*(.*?)\\s*$`, 'm'));
    return m ? m[1].replace(/^['"]|['"]$/g, '') : undefined;
  } catch { return undefined; }
}

/** Nome do projeto compose do produto. */
export function projectName(cwd = process.cwd()) {
  const cfg = composeConfig(cwd);
  if (cfg?.name) return cfg.name;
  return process.env.COMPOSE_PROJECT_NAME || dotenvValue(cwd, 'COMPOSE_PROJECT_NAME') || 'catraca';
}

/** Porta publicada do app segundo a configuração (0 = efêmera; null se não houver). */
export function publishedPort(cfg) {
  const p = cfg?.services?.app?.ports?.[0]?.published;
  if (p === undefined || p === null || p === '') return null;
  return Number(p);
}

/** Porta real do app de pé (`docker compose port app 3000`), ou null. */
export function livePort(cwd = process.cwd()) {
  const r = compose(['port', 'app', '3000'], { cwd });
  if (r.code !== 0) return null;
  const m = r.stdout.trim().split('\n')[0]?.match(/:(\d+)$/);
  return m ? Number(m[1]) : null;
}

/** Argumentos do projeto de gates: -p <projeto>-gates -f compose.gates.yaml [-f override]. */
export function gatesArgs(cwd = process.cwd(), project = projectName(cwd)) {
  const args = ['-p', `${project}-gates`, '-f', GATES_FILE];
  if (fs.existsSync(path.join(cwd, GATES_OVERRIDE))) args.push('-f', GATES_OVERRIDE);
  return args;
}

/** IDs de containers (inclusive parados) com o rótulo do projeto. */
export function projectContainers(project) {
  const r = run('docker', ['ps', '-a', '--filter', `label=com.docker.compose.project=${project}`, '--format', '{{.ID}} {{.Names}} {{.Status}}']);
  return r.stdout.split('\n').filter(Boolean);
}

/**
 * Executa um comando repassando stdout/stderr ao terminal e guardando a saída.
 * Resolve { code, output }.
 */
export function spawnTee(cmd, args, opts = {}) {
  return new Promise((resolve) => {
    const child = spawn(cmd, args, { stdio: ['ignore', 'pipe', 'pipe'], ...opts });
    let output = '';
    child.stdout.on('data', (d) => { output += d; process.stdout.write(d); });
    child.stderr.on('data', (d) => { output += d; process.stderr.write(d); });
    child.on('error', (e) => resolve({ code: 127, output: `${output}${e.message}\n` }));
    child.on('close', (code, signal) => resolve({ code: code ?? (signal ? 1 : 0), output }));
  });
}
