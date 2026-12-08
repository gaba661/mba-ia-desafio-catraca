#!/usr/bin/env node
// Confere os artefatos do processo (PRD, specs, contratos, relatórios, state.json, commits).
//   node scripts/check-artifacts.mjs          tolerante: confere só o que existe
//   node scripts/check-artifacts.mjs --final  exige tudo pronto (entrega)
// Uma linha por verificação ("ok …" ou "FALHA …: detalhe"), total no fim; código 0 sem falhas, 1 com falhas.
// Relatórios e evidências só contam depois de commitados: arquivos não rastreados (eval-draft-*,
// eval-evidence-* da avaliação em curso) são ignorados. Só stdlib; roda em Linux e macOS.
import fs from 'node:fs';
import path from 'node:path';
import { contractIds, gitTry, parseArgs, parseReport, readStateSafe, repoRoot } from './lib/common.mjs';

const { flags } = parseArgs(process.argv.slice(2));
const FINAL = Boolean(flags.final);
const root = repoRoot();
process.chdir(root);

const STATUSES = ['pending', 'specified', 'in_progress', 'evaluating', 'done', 'failed'];
const ATTRIBUTION_RE = /co-authored-by|claude-session|generated with|noreply@anthropic/i;
const PROVENANCE = ['Data', 'Commit avaliado', 'Ferramenta', 'Modelo', 'Sessão', 'Contrato', 'Veredito'];
const README_SECTIONS = ['Como rodar', 'Endereços', 'Credenciais', 'Mapa dos artefatos', 'Decisões'];
const README_MARKERS = ['*(preenchido ao longo das waves)*', '*(a preencher)*'];

let oks = 0;
const failures = [];
function ok(msg) { oks++; console.log(`ok ${msg}`); }
function fail(msg, detail) { failures.push(msg); console.log(`FALHA ${msg}: ${detail}`); }
function check(cond, msg, detail) { if (cond) ok(msg); else fail(msg, detail); return cond; }

const read = (p) => fs.readFileSync(p, 'utf8');
const git = (args) => gitTry(args, { cwd: root });

/** Arquivos rastreados pelo git (relativos à raiz). */
const tracked = new Set(git(['ls-files', '-z']).stdout.split('\0').filter(Boolean));

/** Linhas de tabela markdown → células (sem as bordas). */
function cells(line) {
  return line.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map((c) => c.trim());
}

/** Texto de uma seção "## Título" (até a próxima "## "). */
function section(text, title) {
  const lines = text.split('\n');
  const i = lines.findIndex((l) => new RegExp(`^##\\s+${title}`).test(l));
  if (i < 0) return null;
  const out = [];
  for (const l of lines.slice(i + 1)) {
    if (/^##\s/.test(l)) break;
    out.push(l);
  }
  return out.join('\n');
}

// ---------------------------------------------------------------- state.json
const state = readStateSafe(root);
if (!check(state && state.features && typeof state.features === 'object', 'docs/state.json legível', 'arquivo ausente ou JSON inválido')) {
  finish();
}
const features = state.features;
const fids = Object.keys(features).sort();

// ---------------------------------------------------------------- PRD
const prdPath = state.prd || 'docs/prd.md';
let prd = '';
if (check(fs.existsSync(prdPath), `PRD existe (${prdPath})`, 'arquivo não encontrado')) {
  prd = read(prdPath);
  const missingFeat = fids.filter((f) => !new RegExp(`^\\|\\s*${f}\\s*\\|`, 'm').test(prd) || !new RegExp(`^###\\s+${f}\\b`, 'm').test(prd));
  check(missingFeat.length === 0, 'PRD lista todas as features do state.json (tabela e seção)', `faltam ${missingFeat.join(', ')}`);

  const rules = Array.from({ length: 13 }, (_, i) => `R${String(i + 1).padStart(2, '0')}`);
  const missingRules = rules.filter((r) => !new RegExp(`\\b${r}\\b`).test(prd));
  check(missingRules.length === 0, 'PRD cita as regras R01 a R13', `faltam ${missingRules.join(', ')}`);

  const cxRows = prd.split('\n').filter((l) => /^\|\s*CX-\d+\s*\|/.test(l)).map(cells);
  const missingEdges = [];
  for (const f of fids) {
    for (const dep of features[f].depends_on ?? []) {
      const edge = `${dep}→${f}`;
      if (!cxRows.some((c) => c.some((x) => x.replace(/\s/g, '') === edge))) missingEdges.push(edge);
    }
  }
  check(missingEdges.length === 0, 'PRD tem ao menos um CX por aresta do grafo', `arestas sem CX: ${missingEdges.join(', ')}`);

  const badCx = cxRows.filter((c) => !fids.includes(c[c.length - 1])).map((c) => `${c[0]} → "${c[c.length - 1]}"`);
  check(badCx.length === 0, 'coluna Contrato de cada CX aponta feature existente', badCx.join(', '));
}

/** Critérios da feature no PRD: AC-Fxx-nn (seção 6) e CX cuja coluna Contrato é a feature. */
function criteriaFor(fid) {
  const acs = [];
  for (const m of prd.matchAll(new RegExp(`^-\\s*(AC-${fid}-\\d+):(.*)$`, 'gm'))) acs.push({ id: m[1], text: m[2] });
  const cxs = prd.split('\n').filter((l) => /^\|\s*CX-\d+\s*\|/.test(l)).map(cells)
    .filter((c) => c[c.length - 1] === fid).map((c) => ({ id: c[0], text: c.join(' ') }));
  return [...acs, ...cxs];
}

// ---------------------------------------------------------------- features
for (const fid of fids) {
  const f = features[fid];
  check(STATUSES.includes(f.status), `${fid}: status válido`, `"${f.status}" fora de ${STATUSES.join('|')}`);
  const folder = f.folder;
  if (!folder) { fail(`${fid}: campo folder`, 'vazio no state.json'); continue; }
  const exists = fs.existsSync(folder);
  if (!exists && f.status === 'pending') continue;
  if (!check(exists, `${fid}: pasta ${folder}`, `pasta não existe (status ${f.status})`)) continue;
  const missingDocs = ['spec.md', 'plan.md', 'contract.md'].filter((n) => !fs.existsSync(path.join(folder, n)));
  if (!check(missingDocs.length === 0, `${fid}: spec, plano e contrato`, `faltam ${missingDocs.map((n) => `${folder}/${n}`).join(', ')}`)) continue;

  checkContract(fid, `${folder}/contract.md`);
  checkReports(fid, folder);
  checkStateEntry(fid, f);
}

function checkContract(fid, file) {
  const text = read(file);
  const heads = [...text.matchAll(/^####\s+`([A-Z0-9][A-Z0-9-]*)`/gm)].map((m) => m[1]);
  const dup = heads.filter((id, i) => heads.indexOf(id) !== i);
  check(dup.length === 0, `${fid}: IDs de item únicos no contrato`, `repetidos: ${[...new Set(dup)].join(', ')}`);
  const ids = contractIds(text);

  const map = section(text, 'Mapa de cobertura');
  if (!check(map !== null, `${fid}: contrato tem "Mapa de cobertura"`, file)) return;
  const rows = map.split('\n').filter((l) => /^\|/.test(l)).map(cells)
    .filter((c) => !/^-+$/.test(c[0].replace(/:/g, '')) && !/^crit[ée]rio/i.test(c[0]));

  const crit = criteriaFor(fid);
  const missingRows = crit.filter((c) => !rows.some((r) => new RegExp(`^${c.id}\\b`).test(r[0]))).map((c) => c.id);
  check(missingRows.length === 0, `${fid}: mapa de cobertura com todos os critérios do PRD`, `sem linha no mapa: ${missingRows.join(', ')}`);

  const cited = new Set();
  for (const r of rows) for (const m of (r.slice(1).join(' ')).matchAll(/`([A-Z0-9][A-Z0-9-]*)`/g)) cited.add(m[1]);
  const unknown = [...cited].filter((id) => !ids.includes(id));
  check(unknown.length === 0, `${fid}: IDs citados no mapa existem no contrato`, `inexistentes: ${unknown.join(', ')}`);
  const unmapped = ids.filter((id) => !cited.has(id));
  check(unmapped.length === 0, `${fid}: todo item aparece no mapa`, `fora do mapa: ${unmapped.join(', ')}`);

  const rulesCited = new Set();
  for (const c of crit) for (const m of c.text.matchAll(/\bR(0[1-9]|1[0-3])\b/g)) rulesCited.add(m[0]);
  const itemsText = text.slice(Math.max(0, text.search(/^####\s+`/m)));
  const rulesMissing = [...rulesCited].filter((r) => !new RegExp(`\\b${r}\\b`).test(itemsText));
  check(rulesMissing.length === 0, `${fid}: regras dos critérios cobertas por itens`, `sem item: ${rulesMissing.join(', ')}`);
}

function provenance(text) {
  const out = {};
  for (const k of PROVENANCE) {
    const m = text.match(new RegExp(`^-\\s*${k}:\\s*(.+)$`, 'm'));
    if (m) out[k] = m[1].trim();
  }
  return out;
}

function checkReports(fid, folder) {
  const reports = [...tracked].filter((p) => p.startsWith(`${folder}/`) && /\/eval-report-[^/]+\.md$/.test(p)).sort();
  for (const rep of reports) {
    const label = `${fid}: ${path.basename(rep)}`;
    if (!fs.existsSync(rep)) { fail(label, 'rastreado mas ausente na árvore'); continue; }
    const text = read(rep);
    const prov = provenance(text);
    const missing = PROVENANCE.filter((k) => !prov[k]);
    check(missing.length === 0, `${label} com bloco de proveniência`, `faltam: ${missing.join(', ')}`);

    const log = git(['log', '--follow', '--format=%H', '--', rep]).stdout.split('\n').filter(Boolean);
    check(log.length === 1, `${label} em um único commit`, `${log.length} commits: ${log.map((h) => h.slice(0, 7)).join(', ')}`);
    const repCommit = log[log.length - 1];

    const evaluated = (prov['Commit avaliado'] || '').match(/^[0-9a-f]{7,40}/)?.[0];
    if (evaluated && repCommit) {
      const anc = git(['merge-base', '--is-ancestor', evaluated, repCommit]);
      check(anc.code === 0, `${label}: commit avaliado é ancestral do relatório`, `${evaluated.slice(0, 7)} não é ancestral de ${repCommit.slice(0, 7)}`);
    } else fail(`${label}: commit avaliado`, 'ausente ou ilegível na proveniência');

    const contractPath = `${folder}/contract.md`;
    const atCommit = repCommit ? git(['show', `${repCommit}:${contractPath}`]) : { code: 1 };
    const contractText = atCommit.code === 0 ? atCommit.stdout : read(contractPath);
    const ids = contractIds(contractText);
    const { items } = parseReport(text);
    const bad = ids.filter((id) => (items.get(id)?.verdicts.length ?? 0) !== 1);
    check(bad.length === 0, `${label}: um veredito por item do contrato`, `itens sem exatamente um **Veredito:**: ${bad.join(', ')}`);

    const missingEv = [];
    for (const it of items.values()) {
      for (const ev of it.evidence) {
        if (!/^eval-evidence-/.test(ev) && !ev.startsWith(`${folder}/`)) continue;
        const p = ev.startsWith(`${folder}/`) ? ev : `${folder}/${ev}`;
        const isTracked = tracked.has(p) || [...tracked].some((t) => t.startsWith(`${p.replace(/\/$/, '')}/`));
        if (!isTracked) missingEv.push(`${it.id}: ${ev}`);
      }
    }
    check(missingEv.length === 0, `${label}: evidências citadas existem`, missingEv.join('; '));
  }
}

function reportVerdict(rep) {
  if (!rep || !fs.existsSync(rep)) return null;
  return (provenance(read(rep)).Veredito || '').match(/^(APROVADO|REPROVADO)/)?.[1] ?? null;
}

function checkStateEntry(fid, f) {
  if (f.status === 'done') {
    const rep = f.latest_report;
    const repOk = rep && fs.existsSync(rep) && tracked.has(rep);
    check(repOk, `${fid}: done com latest_report existente`, rep ? `${rep} não existe ou não está commitado` : 'latest_report vazio');
    check(f.verdict === 'aprovado', `${fid}: done com verdict aprovado`, `verdict = ${f.verdict}`);
    if (repOk) {
      check(reportVerdict(rep) === 'APROVADO', `${fid}: relatório de done é APROVADO`, `${rep}: veredito ${reportVerdict(rep)}`);
      const ev = (provenance(read(rep))['Commit avaliado'] || '').match(/^[0-9a-f]{7,40}/)?.[0] ?? '';
      const same = f.evaluated_commit && ev && (ev.startsWith(f.evaluated_commit) || f.evaluated_commit.startsWith(ev));
      check(Boolean(same), `${fid}: evaluated_commit igual ao do relatório`, `state ${f.evaluated_commit} · relatório ${ev || '(ausente)'}`);
    }
  }
  if (f.status === 'failed') check(Boolean(f.failure_reason), `${fid}: failed com failure_reason`, 'failure_reason vazio');
  if (f.latest_report && f.status !== 'done') {
    check(fs.existsSync(f.latest_report), `${fid}: latest_report existe`, f.latest_report);
  }
}

// ---------------------------------------------------------------- commits sem atribuição
{
  const r = git(['log', 'HEAD', '--format=%H%x00%B%x1e']);
  if (r.code !== 0) fail('commits sem atribuição', `git log falhou: ${r.stderr.trim()}`);
  else {
    const bad = r.stdout.split('\x1e').map((s) => s.trim()).filter(Boolean)
      .map((s) => s.split('\0')).filter(([, body]) => ATTRIBUTION_RE.test(body ?? ''))
      .map(([h, body]) => `${h.slice(0, 12)} (${(body.match(ATTRIBUTION_RE) || [''])[0]})`);
    check(bad.length === 0, 'commits sem atribuição (Co-Authored-By, Claude-Session, Generated with)', `commits com atribuição: ${bad.join(', ')}`);
  }
}

// ---------------------------------------------------------------- --final
if (FINAL) {
  const notDone = fids.filter((f) => features[f].status !== 'done');
  check(notDone.length === 0, 'final: todas as features done', `não concluídas: ${notDone.map((f) => `${f} (${features[f].status})`).join(', ')}`);
  for (const fid of fids) {
    const f = features[fid];
    const folder = f.folder;
    const reports = folder ? [...tracked].filter((p) => p.startsWith(`${folder}/`) && /\/eval-report-[^/]+\.md$/.test(p)).sort() : [];
    const last = reports[reports.length - 1];
    check(last && reportVerdict(last) === 'APROVADO', `final: ${fid} com último relatório aprovado`, last ? `${last}: ${reportVerdict(last)}` : 'nenhum relatório commitado');
  }
  if (check(fs.existsSync('README.md'), 'final: README.md existe', 'ausente')) {
    const readme = read('README.md');
    const missingSec = README_SECTIONS.filter((s) => !new RegExp(`^##\\s+${s}\\s*$`, 'm').test(readme));
    check(missingSec.length === 0, 'final: README com as cinco seções', `faltam: ${missingSec.join(', ')}`);
    const markers = README_MARKERS.filter((m) => readme.includes(m));
    check(markers.length === 0, 'final: README sem marcadores pendentes', `encontrados: ${markers.join(' ')}`);
    const waves = {};
    for (const fid of fids) (waves[features[fid].wave] ??= []).push(fid);
    for (const [w, list] of Object.entries(waves)) {
      if (list.length < 2) continue;
      for (const fid of list) {
        const pr = features[fid].pr;
        check(Boolean(pr) && readme.includes(pr), `final: ${fid} (wave ${w}) com PR no state.json e no README`, pr ? `${pr} não está no README` : 'pr vazio');
      }
    }
  }
}

finish();

function finish() {
  console.log(`check-artifacts${FINAL ? ' --final' : ''}: ${oks} ok, ${failures.length} falha(s)`);
  process.exit(failures.length ? 1 : 0);
}
