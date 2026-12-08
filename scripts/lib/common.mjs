// Utilitários comuns dos scripts do harness. Só stdlib; roda em Linux e macOS.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

export const FEATURE_RE = /^F\d{2}$/;

/** Executa um comando e captura a saída. Nunca lança por código de saída ≠ 0. */
export function run(cmd, args = [], opts = {}) {
  const r = spawnSync(cmd, args, {
    encoding: 'utf8',
    maxBuffer: 256 * 1024 * 1024,
    stdio: ['ignore', 'pipe', 'pipe'],
    ...opts,
  });
  if (r.error && r.error.code === 'ENOENT') {
    return { code: 127, stdout: '', stderr: `comando não encontrado: ${cmd}`, error: r.error };
  }
  return { code: r.status ?? 1, stdout: r.stdout ?? '', stderr: r.stderr ?? '', error: r.error, signal: r.signal };
}

/** git com captura; lança se falhar (use gitTry para não lançar). */
export function git(args, opts = {}) {
  const r = run('git', args, opts);
  if (r.code !== 0) throw new Error(`git ${args.join(' ')} falhou: ${r.stderr.trim() || r.stdout.trim()}`);
  return r.stdout.replace(/\n$/, '');
}

export function gitTry(args, opts = {}) {
  return run('git', args, opts);
}

export function repoRoot(cwd = process.cwd()) {
  return git(['rev-parse', '--show-toplevel'], { cwd });
}

/** Raiz do repositório principal (mesmo quando chamado de dentro de um worktree). */
export function mainRepoRoot(cwd = process.cwd()) {
  const common = git(['rev-parse', '--path-format=absolute', '--git-common-dir'], { cwd });
  return path.dirname(common);
}

export function currentBranch(cwd) {
  return git(['branch', '--show-current'], { cwd });
}

export function porcelain(cwd, extra = []) {
  return git(['status', '--porcelain', ...extra], { cwd })
    .split('\n')
    .filter(Boolean);
}

export function isoNow() {
  return new Date().toISOString().replace(/\.\d{3}Z$/, 'Z');
}

/** Timestamp UTC para nome de arquivo: AAAA-MM-DDTHH-MM-SSZ */
export function fileTs(d = new Date()) {
  return d.toISOString().replace(/\.\d{3}Z$/, 'Z').replace(/:/g, '-');
}

export function die(msg, code = 1) {
  process.stderr.write(`erro: ${msg}\n`);
  process.exit(code);
}

export function assertFeature(fid) {
  if (!fid || !FEATURE_RE.test(fid)) die(`ID de feature inválido: ${fid ?? '(vazio)'} (esperado Fnn)`);
  return fid;
}

/** Pasta docs/Fxx-* da feature (relativa à raiz). Usa state.json como reserva. */
export function featureFolder(root, fid, { mustExist = true } = {}) {
  const docs = path.join(root, 'docs');
  const found = fs.existsSync(docs)
    ? fs.readdirSync(docs, { withFileTypes: true })
        .filter((d) => d.isDirectory() && d.name.startsWith(`${fid}-`))
        .map((d) => `docs/${d.name}`)
    : [];
  if (found.length > 1) die(`mais de uma pasta para ${fid}: ${found.join(', ')}`);
  if (found.length === 1) return found[0];
  const st = readStateSafe(root);
  const planned = st?.features?.[fid]?.folder;
  if (!mustExist && planned) return planned;
  die(`pasta docs/${fid}-* não encontrada`);
}

export function slugFromFolder(folder, fid) {
  return path.basename(folder).slice(fid.length + 1);
}

export const STATE_PATH = 'docs/state.json';

export function readState(root) {
  return JSON.parse(fs.readFileSync(path.join(root, STATE_PATH), 'utf8'));
}

export function readStateSafe(root) {
  try { return readState(root); } catch { return null; }
}

export function writeState(root, state) {
  fs.writeFileSync(path.join(root, STATE_PATH), JSON.stringify(state, null, 2) + '\n');
}

export function readPackageScripts(root) {
  try {
    return JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8')).scripts ?? {};
  } catch {
    return {};
  }
}

/**
 * Faz o parse da saída de `claude -p --output-format json`.
 * Tolera texto antes do JSON (ex.: aviso sobre stdin): tenta o texto inteiro, depois a última
 * linha que começa com "{", depois do primeiro "{" até o fim.
 */
export function parseClaudeJson(text) {
  const t = (text ?? '').trim();
  const tries = [t];
  const lines = t.split('\n');
  for (let i = lines.length - 1; i >= 0; i--) {
    if (lines[i].trimStart().startsWith('{')) { tries.push(lines.slice(i).join('\n')); break; }
  }
  const first = t.indexOf('{');
  if (first >= 0) tries.push(t.slice(first));
  for (const c of tries) {
    try {
      const v = JSON.parse(c);
      if (v && typeof v === 'object' && !Array.isArray(v)) return v;
    } catch { /* tenta o próximo */ }
  }
  return null;
}

/** Modelos usados, a partir de modelUsage do JSON do claude. */
export function modelsFrom(result) {
  return Object.keys(result?.modelUsage ?? {});
}

/** "2.1.339 (Claude Code)" → "Claude Code 2.1.339" */
export function claudeToolLabel(versionOutput) {
  const v = (versionOutput ?? '').trim().split(/\s+/)[0] || 'desconhecida';
  return `Claude Code ${v}`;
}

/** IDs dos itens do contrato, pelos cabeçalhos "#### `ID`". */
export function contractIds(text) {
  const ids = [];
  for (const m of text.matchAll(/^####\s+`([A-Z0-9][A-Z0-9-]*)`/gm)) if (!ids.includes(m[1])) ids.push(m[1]);
  return ids;
}

/**
 * Lê os blocos de item do relatório ("### `ID`" + "**Veredito:** X") e as falhas de
 * pré-requisitos/gates (linhas "- ✗" na seção "## Pré-requisitos e gates").
 */
export function parseReport(text) {
  const items = new Map();
  const lines = text.split('\n');
  let cur = null;
  let section = '';
  let gatesFailed = 0;
  for (const line of lines) {
    if (/^##\s+/.test(line) && !/^###/.test(line)) { section = line.replace(/^##\s+/, '').trim(); cur = null; continue; }
    const h = line.match(/^###\s+`([A-Z0-9][A-Z0-9-]*)`/);
    if (h) { cur = { id: h[1], verdicts: [], evidence: [] }; items.set(h[1], cur); continue; }
    if (/^pr[ée]-requisitos e gates/i.test(section) && /^\s*-\s*✗/.test(line)) gatesFailed++;
    if (!cur) continue;
    const v = line.match(/^\*\*Veredito:\*\*\s*(APROVADO|REPROVADO|BLOQUEADO)\b/);
    if (v) cur.verdicts.push(v[1]);
    if (/^\*\*Evid[êe]ncia:\*\*/.test(line)) {
      for (const m of line.matchAll(/`([^`]+)`/g)) cur.evidence.push(m[1]);
    }
  }
  return { items, gatesFailed };
}

/** Lê um JSON de settings que pode ser caminho de arquivo ou JSON literal. */
export function loadSettingsArg(value) {
  if (!value) return null;
  const v = value.trim();
  if (v.startsWith('{')) return JSON.parse(v);
  return JSON.parse(fs.readFileSync(v, 'utf8'));
}

/** Mescla settings: objetos recursivamente, arrays por união. */
export function mergeSettings(a, b) {
  if (Array.isArray(a) && Array.isArray(b)) return [...new Set([...a, ...b])];
  if (a && b && typeof a === 'object' && typeof b === 'object' && !Array.isArray(a) && !Array.isArray(b)) {
    const out = { ...a };
    for (const [k, v] of Object.entries(b)) out[k] = k in a ? mergeSettings(a[k], v) : v;
    return out;
  }
  return b === undefined ? a : b;
}

export function ensureDir(p) {
  fs.mkdirSync(p, { recursive: true });
  return p;
}

/** Argumentos simples: posicionais e --flag [valor]. */
export function parseArgs(argv, flagsWithValue = []) {
  const pos = [];
  const flags = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith('--')) {
      const [k, inline] = a.slice(2).split('=', 2);
      if (inline !== undefined) flags[k] = inline;
      else if (flagsWithValue.includes(k)) {
        if (i + 1 >= argv.length) die(`--${k} exige um valor`);
        flags[k] = argv[++i];
      } else flags[k] = true;
    } else pos.push(a);
  }
  return { pos, flags };
}
