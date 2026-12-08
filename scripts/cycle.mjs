#!/usr/bin/env node
// Ciclo de uma feature: implementar → conferir (árvore limpa + gates) → avaliar → corrigir → … (teto de 3 avaliações).
//   npm run cycle -- Fxx [--skip-impl] [--fix-only <relatório>] [--no-dep-check]
// Grava .runs/Fxx/status.json a cada transição e .runs/Fxx/journal.md. Não toca em docs/state.json e não faz push.
// Variáveis: CATRACA_CLAUDE_BIN, CATRACA_IMPL_MODEL (padrão claude-opus-5-5), CATRACA_CLAUDE_SETTINGS (ajuste local).
import fs from 'node:fs';
import path from 'node:path';
import {
  assertFeature, die, ensureDir, featureFolder, fileTs, git, isoNow, parseArgs, parseClaudeJson,
  parseReport, porcelain, readPackageScripts, readStateSafe, repoRoot, run,
} from './lib/common.mjs';

const MAX_EVALS = 3;
const { pos, flags } = parseArgs(process.argv.slice(2), ['fix-only']);
const fid = assertFeature(pos[0]);
const root = repoRoot();
process.chdir(root);

const CLAUDE = process.env.CATRACA_CLAUDE_BIN || 'claude';
const IMPL_MODEL = process.env.CATRACA_IMPL_MODEL || 'claude-opus-5-5';
const EXTRA_SETTINGS = process.env.CATRACA_CLAUDE_SETTINGS || '';

const folder = featureFolder(root, fid);
const runsDir = ensureDir(`.runs/${fid}`);
const statusFile = path.join(runsDir, 'status.json');
const journalFile = path.join(runsDir, 'journal.md');

let status = { feature: fid, phase: 'starting', cycle: 0, verdict: null, report: null, updated_at: isoNow() };

function setPhase(phase, extra = {}) {
  status = { ...status, phase, detail: null, ...extra, updated_at: isoNow() };
  fs.writeFileSync(statusFile, JSON.stringify(status, null, 2) + '\n');
  process.stderr.write(`[cycle ${fid}] ${phase}${extra.detail ? ` — ${extra.detail}` : ''}\n`);
}

function head7() {
  return git(['rev-parse', '--short=7', 'HEAD']);
}

function journal(etapa, quem, extra = '') {
  if (!fs.existsSync(journalFile)) fs.writeFileSync(journalFile, `# Diário ${fid}\n\n`);
  fs.appendFileSync(journalFile, `- ${isoNow()} | ${etapa} | ${quem} | commit ${head7()}${extra ? ` | ${extra}` : ''}\n`);
}

function stop(phase, detail) {
  setPhase(phase, { detail });
  journal(phase, 'cycle.mjs', detail);
  process.exit(phase === 'done' ? 0 : 1);
}

/** Roda um agente (implementador ou corretor) em sessão nova. */
function agent(kind, prompt) {
  const ts = fileTs();
  const outFile = path.join(runsDir, `${kind}-${ts}.json`);
  const errFile = path.join(runsDir, `${kind}-${ts}.stderr.log`);
  const args = [
    '-p', prompt,
    '--model', IMPL_MODEL,
    '--permission-mode', 'bypassPermissions',
    '--output-format', 'json',
    '--setting-sources', 'project,local',
    ...(EXTRA_SETTINGS ? ['--settings', EXTRA_SETTINGS] : []),
    '--name', `${kind}-${fid}-${ts}`,
  ];
  const fdOut = fs.openSync(outFile, 'w');
  const fdErr = fs.openSync(errFile, 'w');
  // stdin = /dev/null: sem isso o CLI espera 3 s e imprime um aviso no stdout antes do JSON.
  const r = run(CLAUDE, args, { stdio: ['ignore', fdOut, fdErr] });
  fs.closeSync(fdOut);
  fs.closeSync(fdErr);
  const result = parseClaudeJson(fs.readFileSync(outFile, 'utf8'));
  const models = Object.keys(result?.modelUsage ?? {}).join(', ') || '?';
  const ok = Boolean(result) && !result.is_error;
  journal(kind, `${path.basename(CLAUDE)} -p (${models})`, `${ok ? 'ok' : `erro (código ${r.code})`} | ${outFile}`);
  return { ok, outFile };
}

/** Árvore limpa + npm run gates (pulado com aviso se o script ainda não existe). */
function check() {
  setPhase('checking');
  const dirty = porcelain(root, ['--untracked-files=all']);
  const log = path.join(runsDir, `gates-${fileTs()}.log`);
  if (dirty.length) {
    fs.writeFileSync(log, `árvore suja depois do agente:\n${dirty.join('\n')}\n`);
    journal('check', 'cycle.mjs', `árvore suja | ${log}`);
    return { ok: false, log };
  }
  if (!readPackageScripts(root).gates) {
    process.stderr.write('[cycle] aviso: script "gates" ainda não existe no package.json; conferência de gates pulada\n');
    journal('check', 'cycle.mjs', 'gates inexistentes (pulado)');
    return { ok: true, log: null };
  }
  const r = run('npm', ['run', 'gates']);
  fs.writeFileSync(log, `${r.stdout}\n${r.stderr}\nexit=${r.code}\n`);
  journal('gates', 'npm run gates', `${r.code === 0 ? 'verde' : `vermelho (${r.code})`} | ${log}`);
  return { ok: r.code === 0, log };
}

function tail(file, n = 60) {
  return fs.readFileSync(file, 'utf8').trimEnd().split('\n').slice(-n).join('\n');
}

/** Conferência com uma chance de correção; segunda falha → needs_human. */
function checkOrFix() {
  let c = check();
  if (c.ok) return;
  setPhase('fixing_gates', { detail: c.log });
  const fx = agent('fix-gates', `Use a skill fix-runner no modo A-gates na feature ${fid} (${folder}): ` +
    `depois do último agente a árvore ficou suja ou os gates falharam. Saída completa em ${c.log}; últimas linhas:\n` +
    `${tail(c.log)}\nSiga AGENTS.md.`);
  if (!fx.ok) stop('needs_human', `corretor de gates terminou com erro (${fx.outFile})`);
  c = check();
  if (!c.ok) stop('needs_human', `gates ou árvore ainda falhando depois do corretor (${c.log})`);
}

function evaluate() {
  setPhase('evaluating', { cycle: status.cycle + 1 });
  const r = run(process.execPath, ['scripts/evaluate.mjs', fid], { stdio: ['ignore', 'pipe', 'inherit'] });
  const line = r.stdout.trim().split('\n').filter((l) => l.startsWith('{')).pop();
  let res = null;
  try { res = JSON.parse(line); } catch { /* tratado abaixo */ }
  if (!res) stop('needs_human', `evaluate.mjs sem linha JSON (código ${r.code})`);
  journal(`avaliação ${status.cycle}`, `evaluate.mjs (${res.model ?? '?'})`,
    `${res.verdict} ${res.pass ?? 0}/${res.fail ?? 0}/${res.blocked ?? 0} | ${res.report ?? '-'}`);
  setPhase('evaluated', { verdict: res.verdict, report: res.report ?? null });
  return res;
}

function failedIds(report) {
  const { items, gatesFailed } = parseReport(fs.readFileSync(report, 'utf8'));
  const ids = [...items.values()].filter((i) => i.verdicts[0] !== 'APROVADO').map((i) => i.id).sort();
  if (gatesFailed) ids.push('__gates__');
  return ids;
}

function fix(report) {
  setPhase('fixing', { detail: report });
  const fx = agent('fix', `Use a skill fix-runner com o relatório ${report} (feature ${fid}, pasta ${folder}). Siga AGENTS.md.`);
  if (!fx.ok) stop('needs_human', `corretor terminou com erro (${fx.outFile})`);
}

// ---- pré-condições
for (const f of ['spec.md', 'plan.md', 'contract.md']) {
  if (!fs.existsSync(path.join(folder, f))) die(`${folder}/${f} não existe (rode o spec-writer e commite antes)`);
}
if (porcelain(root, ['--untracked-files=all']).length) die('árvore suja: commite ou descarte antes do ciclo');
if (!flags['no-dep-check']) {
  const st = readStateSafe(root);
  const deps = st?.features?.[fid]?.depends_on ?? [];
  const pending = deps.filter((d) => st.features[d]?.status !== 'done');
  if (pending.length) die(`dependências ainda não concluídas em docs/state.json: ${pending.join(', ')} (use --no-dep-check para ignorar)`);
}

setPhase('starting', { detail: `branch ${git(['branch', '--show-current']) || '(HEAD destacado)'}` });
journal('início', 'cycle.mjs', JSON.stringify({ skipImpl: Boolean(flags['skip-impl']), fixOnly: flags['fix-only'] ?? null }));

let prevFailed = null;
let skipCheck = false;

if (flags['fix-only']) {
  const rep = String(flags['fix-only']);
  if (!fs.existsSync(rep)) die(`relatório não encontrado: ${rep}`);
  prevFailed = failedIds(rep);
  status.cycle = 1;
  fix(rep);
} else if (flags['skip-impl']) {
  skipCheck = true;
} else {
  setPhase('implementing');
  const im = agent('impl', `Use a skill implement-feature na feature ${fid} (${folder}). Siga AGENTS.md.`);
  if (!im.ok) stop('needs_human', `implementador terminou com erro (${im.outFile})`);
}

for (;;) {
  if (!skipCheck) checkOrFix();
  skipCheck = false;
  const res = evaluate();
  if (res.verdict === 'abortado') stop('needs_human', `avaliação abortada: ${res.reason ?? 'ver stderr'}`);
  if (res.verdict === 'aprovado') stop('done', `aprovado em ${status.cycle} avaliação(ões) | ${res.report}`);
  const failed = failedIds(res.report);
  if (status.cycle >= MAX_EVALS) stop('needs_human', `reprovado na avaliação ${status.cycle} (teto ${MAX_EVALS}): ${failed.join(', ')}`);
  if (prevFailed && prevFailed.join(',') === failed.join(',')) {
    stop('needs_human', `mesmos itens reprovados duas vezes seguidas: ${failed.join(', ')}`);
  }
  prevFailed = failed;
  fix(res.report);
}
