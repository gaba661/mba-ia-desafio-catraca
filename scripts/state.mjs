#!/usr/bin/env node
// Única forma de alterar docs/state.json.
//   npm run state -- list
//   npm run state -- get F03
//   npm run state -- set F03 status=done latest_report=docs/F03-vendas-api/eval-report-….md verdict=aprovado
// "set" só roda na branch main (o estado nunca muda em branch de feature).
import fs from 'node:fs';
import path from 'node:path';
import {
  assertFeature, currentBranch, die, isoNow, readState, repoRoot, writeState,
} from './lib/common.mjs';

const STATUSES = ['pending', 'specified', 'in_progress', 'evaluating', 'done', 'failed'];
const VERDICTS = ['aprovado', 'reprovado'];

// campo → conversor/validador (recebe string, devolve valor ou lança)
const FIELDS = {
  name: (v) => nonEmpty(v),
  wave: (v) => int(v, 1),
  depends_on: (v) => (v === '' || v === 'null' ? [] : v.split(',').map((x) => assertId(x.trim()))),
  status: (v) => oneOf(v, STATUSES),
  folder: (v) => nullable(v, (x) => mustMatch(x, /^docs\/F\d{2}-[a-z0-9-]+$/, 'docs/Fnn-slug')),
  branch: (v) => nullable(v, nonEmpty),
  pr: (v) => nullable(v, (x) => mustMatch(x, /^https:\/\/github\.com\/.+\/pull\/\d+$/, 'URL de PR do GitHub')),
  cycles: (v) => int(v, 0),
  latest_report: (v) => nullable(v, (x) => mustMatch(x, /^docs\/F\d{2}-[^/]+\/eval-report-[^/]+\.md$/, 'docs/Fnn-slug/eval-report-<ts>.md')),
  evaluated_commit: (v) => nullable(v, (x) => mustMatch(x, /^[0-9a-f]{7,40}$/, 'sha do git')),
  verdict: (v) => nullable(v, (x) => oneOf(x, VERDICTS)),
  failure_reason: (v) => nullable(v, nonEmpty),
};

function nullable(v, fn) { return v === 'null' || v === '' ? null : fn(v); }
function nonEmpty(v) { if (!v.trim()) throw new Error('vazio'); return v; }
function int(v, min) {
  if (!/^\d+$/.test(v) || Number(v) < min) throw new Error(`inteiro >= ${min}`);
  return Number(v);
}
function oneOf(v, list) { if (!list.includes(v)) throw new Error(`um de: ${list.join('|')}`); return v; }
function mustMatch(v, re, what) { if (!re.test(v)) throw new Error(`formato esperado: ${what}`); return v; }
function assertId(v) { if (!/^F\d{2}$/.test(v)) throw new Error(`ID inválido: ${v}`); return v; }

const root = repoRoot();
const [cmd, ...rest] = process.argv.slice(2);

function usage() {
  die('uso: npm run state -- list | get Fxx | set Fxx campo=valor [campo=valor …]\n' +
    `campos: ${Object.keys(FIELDS).join(', ')}\nstatus: ${STATUSES.join('|')}`, 2);
}

const state = readState(root);

if (cmd === 'list') {
  const rows = Object.entries(state.features).map(([id, f]) =>
    [id, f.status, `w${f.wave}`, f.verdict ?? '-', f.latest_report ?? '-', f.name]);
  for (const r of rows) console.log(r.join('\t'));
} else if (cmd === 'get') {
  const fid = assertFeature(rest[0]);
  const f = state.features[fid];
  if (!f) die(`feature ${fid} não existe em ${'docs/state.json'}`);
  console.log(JSON.stringify({ [fid]: f }, null, 2));
} else if (cmd === 'set') {
  const branch = currentBranch(root);
  if (branch !== 'main') die(`"set" só roda na branch main (atual: ${branch || 'HEAD destacado'})`);
  const fid = assertFeature(rest[0]);
  const pairs = rest.slice(1);
  if (pairs.length === 0) usage();
  const f = state.features[fid] ?? (state.features[fid] = {});
  for (const p of pairs) {
    const eq = p.indexOf('=');
    if (eq <= 0) die(`par inválido: ${p} (esperado campo=valor)`);
    const k = p.slice(0, eq);
    const v = p.slice(eq + 1);
    if (!(k in FIELDS)) die(`campo desconhecido: ${k} (válidos: ${Object.keys(FIELDS).join(', ')})`);
    try { f[k] = FIELDS[k](v); } catch (e) { die(`${k}=${v}: ${e.message}`); }
  }
  if (f.latest_report && !fs.existsSync(path.join(root, f.latest_report))) {
    die(`latest_report não existe: ${f.latest_report}`);
  }
  if (f.status === 'done' && (!f.latest_report || f.verdict !== 'aprovado')) {
    die('status=done exige latest_report existente e verdict=aprovado');
  }
  if (f.status === 'failed' && !f.failure_reason) die('status=failed exige failure_reason');
  if (f.status !== 'failed' && 'failure_reason' in f && f.failure_reason === null) delete f.failure_reason;
  const now = isoNow();
  f.updated_at = now;
  state.updated_at = now;
  writeState(root, state);
  console.log(JSON.stringify({ [fid]: f }, null, 2));
} else {
  usage();
}
