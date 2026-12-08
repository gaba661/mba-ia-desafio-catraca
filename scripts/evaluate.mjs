#!/usr/bin/env node
// Avaliação independente de uma feature: npm run evaluate -- Fxx
//
// 1. Exige árvore limpa; anota commit, branch e timestamp.
// 2. Roda o avaliador em sessão nova (`claude -p`, skill evaluator), sem acesso a src/, tests/, .runs/.
// 3. Tira a proveniência do JSON da execução (modelUsage, session_id) e de `claude --version`.
// 4. Confere que só o rascunho e as evidências foram criados e que há um veredito por item do contrato.
// 5. Renomeia o rascunho para eval-report-<TS>.md com a proveniência, commita só isso e imprime uma linha JSON.
//
// Variáveis: CATRACA_CLAUDE_BIN (padrão claude), CATRACA_EVAL_MODEL (padrão claude-sonnet-5-5),
// CATRACA_CLAUDE_SETTINGS (ajuste local opcional: arquivo ou JSON mesclado às settings do avaliador),
// CATRACA_EVAL_TIMEOUT_MIN (opcional).
import fs from 'node:fs';
import path from 'node:path';
import {
  assertFeature, claudeToolLabel, contractIds, currentBranch, ensureDir, featureFolder, fileTs, git,
  gitTry, loadSettingsArg, mergeSettings, modelsFrom, parseArgs, parseClaudeJson, parseReport, porcelain,
  repoRoot, run,
} from './lib/common.mjs';

const MARKER = '<!-- PROVENIENCIA -->';
const BASE_SETTINGS = {
  permissions: {
    deny: ['Read(./src/**)', 'Read(./tests/**)', 'Read(./.runs/**)', 'Edit', 'NotebookEdit'],
  },
};

const { pos } = parseArgs(process.argv.slice(2));
const fid = assertFeature(pos[0]);
const root = repoRoot();
process.chdir(root);

const CLAUDE = process.env.CATRACA_CLAUDE_BIN || 'claude';
const MODEL = process.env.CATRACA_EVAL_MODEL || 'claude-sonnet-5-5';

let out = { feature: fid, verdict: 'abortado', pass: 0, fail: 0, blocked: 0, report: null, evaluated_commit: null, model: null };

function finish(code, extra = {}) {
  out = { ...out, ...extra };
  process.stdout.write(JSON.stringify(out) + '\n');
  process.exit(code);
}

function abort(reason, extra = {}) {
  process.stderr.write(`avaliação abortada: ${reason}\n`);
  finish(1, { verdict: 'abortado', reason, ...extra });
}

// 1. pré-condições
if (porcelain(root, ['--untracked-files=all']).length > 0) abort('árvore suja: commite ou descarte antes de avaliar');
const COMMIT = git(['rev-parse', 'HEAD']);
const BRANCH = currentBranch(root) || '(HEAD destacado)';
out.evaluated_commit = COMMIT;

const folder = featureFolder(root, fid);
// Timestamp único: nunca reaproveita nome de relatório, rascunho ou pasta de evidências existentes.
let now = new Date();
const taken = (ts) => [`eval-report-${ts}.md`, `eval-draft-${ts}.md`, `eval-evidence-${ts}`]
  .some((n) => fs.existsSync(`${folder}/${n}`));
while (taken(fileTs(now))) {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 1100);
  now = new Date();
}
const TS = fileTs(now);
const DATE = now.toISOString().replace(/\.\d{3}Z$/, 'Z');
const contract = `${folder}/contract.md`;
if (!fs.existsSync(contract)) abort(`contrato não encontrado: ${contract}`);
const ids = contractIds(fs.readFileSync(contract, 'utf8'));
if (ids.length === 0) abort(`nenhum item (#### \`ID\`) em ${contract}`);

const draft = `${folder}/eval-draft-${TS}.md`;
const report = `${folder}/eval-report-${TS}.md`;
const evDir = `${folder}/eval-evidence-${TS}`;
const runsDir = ensureDir(`.runs/${fid}`);

// 2. settings do avaliador (um único --settings: o CLI aceita só um valor)
let settings = BASE_SETTINGS;
try {
  const extra = loadSettingsArg(process.env.CATRACA_CLAUDE_SETTINGS);
  if (extra) settings = mergeSettings(BASE_SETTINGS, extra);
} catch (e) {
  abort(`CATRACA_CLAUDE_SETTINGS inválido: ${e.message}`);
}
const settingsFile = path.join(runsDir, `eval-settings-${TS}.json`);
fs.writeFileSync(settingsFile, JSON.stringify(settings, null, 2) + '\n');

const prompt = [
  `Use a skill evaluator para avaliar a feature ${fid} contra ${contract}.`,
  `Escreva o rascunho do relatório em ${draft} (formato de .claude/skills/evaluator/references/report-template.md,`,
  `com a linha ${MARKER} logo abaixo do título) e as evidências em ${evDir}/.`,
  'Não leia src/, tests/ nem .runs/. Não altere nenhum outro arquivo. Não faça commit.',
].join('\n');

const jsonOut = path.join(runsDir, `eval-${TS}.json`);
const errOut = path.join(runsDir, `eval-${TS}.stderr.log`);
const args = [
  '-p', prompt,
  '--model', MODEL,
  '--output-format', 'json',
  '--setting-sources', 'project,local',
  '--permission-mode', 'acceptEdits',
  '--allowedTools', 'Bash,Read,Write,Glob,Grep',
  '--settings', settingsFile,
  '--name', `eval-${fid}-${TS}`,
];

process.stderr.write(`avaliando ${fid} no commit ${COMMIT.slice(0, 7)} (${BRANCH}) com ${MODEL}; saída em ${jsonOut}\n`);
const fdOut = fs.openSync(jsonOut, 'w');
const fdErr = fs.openSync(errOut, 'w');
const timeoutMin = Number(process.env.CATRACA_EVAL_TIMEOUT_MIN || 0);
// stdin = /dev/null ('ignore'): sem isso o CLI espera 3 s e imprime um aviso no stdout antes do JSON.
const r = run(CLAUDE, args, { stdio: ['ignore', fdOut, fdErr], ...(timeoutMin > 0 ? { timeout: timeoutMin * 60_000 } : {}) });
fs.closeSync(fdOut);
fs.closeSync(fdErr);

// 3. proveniência pelo JSON
const result = parseClaudeJson(fs.readFileSync(jsonOut, 'utf8'));
const models = modelsFrom(result);
out.model = models.join(', ') || null;

// 4. o que mudou na árvore
const headNow = git(['rev-parse', 'HEAD']);
if (headNow !== COMMIT) abort(`o avaliador mudou o HEAD (${COMMIT.slice(0, 7)} → ${headNow.slice(0, 7)}); nada foi desfeito, confira à mão`);

const changed = porcelain(root, ['--untracked-files=all']);
const allowed = (line) => line.startsWith('?? ') && (line.slice(3) === draft || line.slice(3).startsWith(`${evDir}/`));
const offending = changed.filter((l) => !allowed(l));

function discard(reason) {
  const dest = ensureDir(path.join(runsDir, `descartado-${TS}`));
  const tracked = changed.filter((l) => !l.startsWith('?? ')).map((l) => l.slice(3).split(' -> ').pop());
  if (tracked.length) {
    fs.writeFileSync(path.join(dest, 'alteracoes.patch'), gitTry(['diff', 'HEAD']).stdout);
    gitTry(['restore', '--staged', '--worktree', '--source=HEAD', '--', ...tracked]);
  }
  for (const l of changed.filter((x) => x.startsWith('?? '))) {
    const p = l.slice(3);
    const target = path.join(dest, p);
    ensureDir(path.dirname(target));
    fs.renameSync(p, target);
  }
  if (fs.existsSync(evDir)) fs.rmSync(evDir, { recursive: true, force: true });
  abort(`${reason} (descartado em ${dest})`);
}

if (r.code !== 0 && r.code !== null) process.stderr.write(`aviso: ${CLAUDE} saiu com código ${r.code} (stderr em ${errOut})\n`);
if (!result) discard(`saída do ${CLAUDE} sem JSON válido (${jsonOut})`);
if (result.is_error) discard(`execução do avaliador terminou com erro: ${String(result.result ?? result.subtype ?? '').slice(0, 200)}`);
if (offending.length) discard(`o avaliador alterou arquivos fora do relatório e das evidências: ${offending.join(', ')}`);
if (!fs.existsSync(draft)) discard(`rascunho do relatório não foi criado: ${draft}`);

// 5. forma do relatório
let text = fs.readFileSync(draft, 'utf8');
const { items, gatesFailed } = parseReport(text);
const missing = ids.filter((id) => !items.has(id));
const badVerdict = ids.filter((id) => items.has(id) && items.get(id).verdicts.length !== 1);
if (missing.length) discard(`itens do contrato sem bloco no relatório: ${missing.join(', ')}`);
if (badVerdict.length) discard(`itens sem exatamente um **Veredito:**: ${badVerdict.join(', ')}`);

const evidenceExists = (p) => [path.join(folder, p), p].some((c) => fs.existsSync(c));
const noEvidence = ids.filter((id) => {
  const it = items.get(id);
  return it.verdicts[0] === 'APROVADO' && !it.evidence.some(evidenceExists);
});
if (noEvidence.length) discard(`itens APROVADO sem arquivo de evidência existente: ${noEvidence.join(', ')}`);

const extraIds = [...items.keys()].filter((id) => !ids.includes(id));
if (extraIds.length) process.stderr.write(`aviso: blocos fora do contrato no relatório: ${extraIds.join(', ')}\n`);

let pass = 0; let fail = 0; let blocked = 0;
for (const id of ids) {
  const v = items.get(id).verdicts[0];
  if (v === 'APROVADO') pass++; else if (v === 'REPROVADO') fail++; else blocked++;
}
const approved = fail === 0 && blocked === 0 && gatesFailed === 0;
const verdict = approved ? 'aprovado' : 'reprovado';

// 6. proveniência no relatório (antes do commit; não é edição de relatório commitado)
const ver = run(CLAUDE, ['--version']);
const tool = claudeToolLabel(ver.stdout);
const block = [
  `- Data: ${DATE}`,
  `- Commit avaliado: ${COMMIT} (branch ${BRANCH})`,
  `- Ferramenta: ${tool} (\`claude -p\`, sessão nova)`,
  `- Modelo: ${out.model ?? 'desconhecido'} (de \`modelUsage\` do JSON da execução)`,
  `- Sessão: ${result.session_id ?? 'desconhecida'}`,
  `- Contrato: ${contract}`,
  `- Veredito: ${approved ? 'APROVADO' : 'REPROVADO'} — ${pass} aprovados · ${fail} reprovados · ${blocked} bloqueados (${ids.length} itens)` +
    (gatesFailed ? ` · ${gatesFailed} pré-requisito(s)/gate(s) com falha` : ''),
].join('\n');

if (text.includes(MARKER)) text = text.replace(MARKER, block);
else {
  const lines = text.split('\n');
  const i = lines.findIndex((l) => /^#\s/.test(l));
  lines.splice(i >= 0 ? i + 1 : 0, 0, '', block);
  text = lines.join('\n');
}
if (fs.existsSync(report)) abort(`relatório já existe, nada foi sobrescrito: ${report}`);
fs.writeFileSync(report, text, { flag: 'wx' });
fs.rmSync(draft);

// 7. commit só do relatório e das evidências
const toAdd = [report, ...(fs.existsSync(evDir) ? [evDir] : [])];
git(['add', '--', ...toAdd]);
const staged = git(['diff', '--cached', '--name-only']).split('\n').filter(Boolean);
const strays = staged.filter((p) => p !== report && !p.startsWith(`${evDir}/`));
if (strays.length) abort(`index com arquivos inesperados: ${strays.join(', ')}`);
const msg = `docs(${fid}): relatório de avaliação ${TS} (commit avaliado ${COMMIT.slice(0, 7)})`;
const c = gitTry(['commit', '-m', msg]);
if (c.code !== 0) abort(`commit do relatório falhou: ${c.stderr.trim() || c.stdout.trim()}`, { report });

finish(approved ? 0 : 2, { verdict, pass, fail, blocked, report, ...(gatesFailed ? { gates_failed: gatesFailed } : {}) });
