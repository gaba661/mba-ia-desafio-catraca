#!/usr/bin/env node
// npm run flow -- [--web URL] [--api URL] [--key K] [--from N] [--until N]
// Fluxo do avaliador (enunciado, passos 2 a 16) contra o produto de pé, com os atrasos reais do gateway
// (o fluxo inteiro leva uns 4 minutos por causa das esperas de 45 s). Só stdlib; Node ≥ 22; Linux e macOS.
//
// - Endereços: --web/--api, senão variáveis WEB/API/KEY, senão a porta do app de pé (docker compose port),
//   senão http://localhost:4300. Chave: --key, KEY ou a chave da seed (README, Credenciais).
// - Um cookie jar por personagem (organizador A, organizador B, participante novo, participante da seed,
//   visitante). Faz POST dos formulários reais e confere o HTML; a API vai com X-Api-Key.
// - Saída: uma linha `PASSO nn: OK|FALHOU — detalhe` por passo; código de saída 1 se algum falhar.
// - --from N: os passos anteriores de que o N depende rodam como preparo (só criam o estado, sem conferir;
//   o preparo do passo 5 compra pela API em vez da vitrine). Notas de preparo e esperas vão para o stderr.
// - Os seletores de HTML ficam no objeto UI (F04, F05, F06): se o markup mudar, ajuste só ali.
import { setTimeout as sleep } from 'node:timers/promises';
import { livePort } from './lib/compose.mjs';
import { repoRoot } from './lib/common.mjs';

// ---------------------------------------------------------------------------------------------------------
// Configuração

const SEED_KEY = 'pk_catraca_demo_7f3a9c2e51d84b06';
const ACCOUNTS = {
  orgA: ['organizador A', 'org.a@catraca.test', 'organizador-a-123'],
  orgB: ['organizador B', 'org.b@catraca.test', 'organizador-b-123'],
  seed: ['participante da seed', 'participante@catraca.test', 'participante-123'],
};
const CARD = {
  fastApproved: '4000000000000001',
  slowApproved: '4000000000000003',
  slowDeclined: '4000000000000004',
};
const MSG = {
  soldOut: 'Ingressos esgotados',
  allowed: 'Entrada liberada',
  alreadyUsed: 'Ingresso já utilizado',
  notConfirmed: 'Ingresso não confirmado',
  invalid: 'Ingresso inválido para este evento',
  eventCancelled: 'Evento cancelado',
};
const PAINEL = ['Confirmados', 'Pendentes', 'Check-ins', 'Vagas disponíveis', 'Receita', 'Estornados'];
const FIRST = 2;
const LAST = 16;

function usage(msg) {
  if (msg) process.stderr.write(`flow: ${msg}\n`);
  process.stderr.write('uso: npm run flow -- [--web URL] [--api URL] [--key K] [--from N] [--until N]\n');
  process.exit(2);
}

function parseCli(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    const m = /^--(web|api|key|from|until)(?:=(.*))?$/.exec(a);
    if (!m) usage(`argumento desconhecido: ${a}`);
    const v = m[2] ?? argv[++i];
    if (v === undefined) usage(`${a} sem valor`);
    out[m[1]] = v;
  }
  return out;
}

function discoverWeb() {
  try {
    const port = livePort(repoRoot());
    return port ? `http://localhost:${port}` : null;
  } catch {
    return null;
  }
}

const cli = parseCli(process.argv.slice(2));
const trimSlash = (u) => u.replace(/\/+$/, '');
const WEB = trimSlash(cli.web ?? process.env.WEB ?? discoverWeb() ?? 'http://localhost:4300');
const API = trimSlash(cli.api ?? process.env.API ?? WEB);
const KEY = cli.key ?? process.env.KEY ?? SEED_KEY;
const FROM = Number(cli.from ?? FIRST);
const UNTIL = Number(cli.until ?? LAST);
if (!Number.isInteger(FROM) || !Number.isInteger(UNTIL) || FROM < FIRST || UNTIL > LAST || FROM > UNTIL) {
  usage(`--from/--until precisam ficar entre ${FIRST} e ${LAST}, com from ≤ until`);
}

// Sufixo único por execução: nomes, e-mails e locais não colidem entre rodadas.
const RUN = new Date().toISOString().replace(/\D/g, '').slice(2, 14);
const PREFIX = `Fluxo ${RUN}`;

// ---------------------------------------------------------------------------------------------------------
// Utilidades

const note = (s) => process.stderr.write(`  · ${s}\n`);
const secs = (ms) => (ms / 1000).toFixed(1).replace('.', ',');
const mgmt = (id) => `/organizador/eventos/${encodeURIComponent(id)}`;

class StepError extends Error {}
function must(cond, msg) {
  if (!cond) throw new StepError(msg);
}

/** Texto visível de um trecho de HTML: sem tags, entidades decodificadas, espaços colapsados. */
function text(html) {
  return String(html ?? '')
    .replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Data local (America/Sao_Paulo) daqui a `days` dias, no formato do input datetime-local. */
function localDateTime(days, hhmm = '20:00') {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit' })
      .formatToParts(new Date()).map((x) => [x.type, x.value]),
  );
  const d = new Date(Date.UTC(Number(p.year), Number(p.month) - 1, Number(p.day) + days));
  return `${d.toISOString().slice(0, 10)}T${hhmm}`;
}

async function sleepUntil(t, why) {
  const ms = t - Date.now();
  if (ms > 0) {
    note(`aguardando ${secs(ms)} s (${why})`);
    await sleep(ms);
  }
}

/** Repete `fn` até `ok(valor)` ou o prazo absoluto `deadline`; devolve { ok, value, at }. */
async function pollUntil(fn, ok, deadline, every = 400) {
  let value;
  for (;;) {
    value = await fn();
    if (ok(value)) return { ok: true, value, at: Date.now() };
    if (Date.now() + every > deadline) return { ok: false, value, at: Date.now() };
    await sleep(every);
  }
}

// ---------------------------------------------------------------------------------------------------------
// Navegador com cookie jar (um por personagem)

class Browser {
  constructor(label) {
    this.label = label;
    this.cookies = new Map();
  }

  store(res) {
    for (const sc of res.headers.getSetCookie()) {
      const [pair, ...attrs] = sc.split(';');
      const i = pair.indexOf('=');
      if (i < 1) continue;
      const name = pair.slice(0, i).trim();
      const value = pair.slice(i + 1).trim();
      const expired = value === '' || attrs.some((a) => {
        const [k, v = ''] = a.split('=').map((s) => s.trim());
        if (/^max-age$/i.test(k)) return Number(v) <= 0;
        if (/^expires$/i.test(k)) return Date.parse(v) < Date.now();
        return false;
      });
      if (expired) this.cookies.delete(name);
      else this.cookies.set(name, value);
    }
  }

  /** GET segue redirecionamentos (como o navegador); POST devolve a resposta crua (status e Location). */
  async request(method, path, form) {
    let url = new URL(path, WEB).href;
    let m = method;
    let body = form && Object.keys(form).length > 0 ? new URLSearchParams(form).toString() : undefined;
    const follow = method === 'GET';
    for (let hop = 0; hop < 6; hop++) {
      const headers = { accept: 'text/html' };
      if (this.cookies.size > 0) headers.cookie = [...this.cookies].map(([k, v]) => `${k}=${v}`).join('; ');
      if (body !== undefined) headers['content-type'] = 'application/x-www-form-urlencoded';
      const res = await fetch(url, { method: m, headers, body, redirect: 'manual', signal: AbortSignal.timeout(20000) });
      this.store(res);
      const html = await res.text();
      const location = res.headers.get('location');
      if (!follow || !location || res.status < 300 || res.status >= 400) {
        return { status: res.status, location, body: html, url };
      }
      url = new URL(location, url).href;
      m = 'GET';
      body = undefined;
    }
    throw new StepError(`${method} ${path}: redirecionamentos demais`);
  }

  get(path) { return this.request('GET', path); }
  post(path, form = {}) { return this.request('POST', path, form); }
}

const P = {
  orgA: new Browser(ACCOUNTS.orgA[0]),
  orgB: new Browser(ACCOUNTS.orgB[0]),
  seed: new Browser(ACCOUNTS.seed[0]),
  visitante: new Browser('visitante'),
};
const logged = new Set();

async function loggedIn(who) {
  if (logged.has(who)) return P[who];
  const [label, email, password] = ACCOUNTS[who];
  const r = await P[who].post('/entrar', { email, password });
  must(r.status === 302 && P[who].cookies.size > 0, `login do ${label} (${email}) respondeu ${r.status}, sem sessão`);
  logged.add(who);
  return P[who];
}

let participantSeq = 0;
/** Cria uma conta de participante pela interface (F02) e devolve o navegador já logado. */
async function newParticipant() {
  participantSeq += 1;
  const b = new Browser('participante novo');
  const email = `fluxo.${RUN}.${participantSeq}@example.com`;
  const r = await b.post('/cadastro', { name: `Participante ${PREFIX}`, email, password: 'fluxo-senha-123' });
  must(r.status === 302 && b.cookies.size > 0, `cadastro de participante (${email}) respondeu ${r.status}`);
  b.email = email;
  return b;
}

// ---------------------------------------------------------------------------------------------------------
// Seletores de HTML. Fonte: specs da F04 (organizer.ts), F05 (docs/F05-vitrine/spec.md, seção 5) e F06
// (docs/F06-checkin/spec.md, seção 5). Ajuste aqui se o markup mudar.

const UI = {
  // F04 — criação devolve 303 para a página de gestão
  createdEventId(res) {
    const m = /\/organizador\/eventos\/([^/?#]+)$/.exec(res.location ?? '');
    return res.status === 303 && m ? decodeURIComponent(m[1]) : null;
  },
  formErrors(html) {
    return [...String(html).matchAll(/<p class="erro">([\s\S]*?)<\/p>/g)].map((m) => text(m[1]));
  },
  // F04 — painel: <section class="painel"> … <dt>Rótulo</dt><dd>valor</dd>
  dashboard(html) {
    const sec = /<section class="painel">([\s\S]*?)<\/section>/.exec(String(html));
    if (!sec) return null;
    const out = {};
    for (const m of sec[1].matchAll(/<dt>([\s\S]*?)<\/dt>\s*<dd>([\s\S]*?)<\/dd>/g)) out[text(m[1])] = text(m[2]);
    return out;
  },
  hasEditForm(html, id) {
    return String(html).includes(`action="${mgmt(id)}/editar"`);
  },
  // F06 — <form action="/organizador/eventos/<id>/checkin"> com campo code; resultado em p.checkin-resultado
  hasCheckinForm(html, id) {
    return String(html).includes(`${mgmt(id)}/checkin"`);
  },
  checkinMessage(html) {
    const m = /<p class="checkin-resultado"[^>]*>([\s\S]*?)<\/p>/.exec(String(html));
    if (m) return text(m[1]);
    const t = text(html);
    const found = Object.values(MSG).filter((s) => s !== MSG.soldOut && t.includes(s));
    return found.length > 0 ? `(fora de p.checkin-resultado) ${found.join(' + ')}` : null;
  },
  // F05 — vitrine: <li class="evento"> começando por <a href="/eventos/<id>">nome</a>
  storefrontShows(html, id, name) {
    return String(html).includes(`/eventos/${id}"`) || text(html).includes(name);
  },
  storefrontCard(html, id) {
    const s = String(html);
    const i = s.indexOf(`href="/eventos/${id}"`);
    if (i < 0) return null;
    const rest = s.slice(i);
    const end = rest.search(/<li class="evento"|<\/ul>/);
    return end < 0 ? rest : rest.slice(0, end);
  },
  // F05 — página do evento: form action="/eventos/<id>/comprar" com campo cardNumber
  hasBuyForm(html, id) {
    const s = String(html);
    return s.includes(`/eventos/${id}/comprar"`) && /name="cardNumber"/.test(s);
  },
  soldOut(html) {
    return text(html).includes(MSG.soldOut);
  },
  // F05 — Meus ingressos: <table class="ingressos">, uma <tr> por ingresso, status em span.status, código em <code>
  myTicketRow(html, eventName) {
    for (const m of String(html).matchAll(/<tr>([\s\S]*?)<\/tr>/g)) {
      const cells = [...m[1].matchAll(/<td[^>]*>([\s\S]*?)<\/td>/g)].map((c) => text(c[1]));
      if (!cells.some((c) => c === eventName)) continue;
      const code = /<code>([\s\S]*?)<\/code>/.exec(m[1]);
      const status = /<span class="status[^"]*">([\s\S]*?)<\/span>/.exec(m[1]);
      return { cells, code: code ? text(code[1]) : null, status: status ? text(status[1]) : null };
    }
    return null;
  },
};

// ---------------------------------------------------------------------------------------------------------
// API de parceiros

async function api(method, path, { key = KEY, body } = {}) {
  const headers = {};
  if (key !== null) headers['x-api-key'] = key;
  let payload;
  if (body !== undefined) {
    headers['content-type'] = 'application/json';
    payload = JSON.stringify(body);
  }
  const res = await fetch(`${API}/api/partner${path}`, {
    method, headers, body: payload, signal: AbortSignal.timeout(20000),
  });
  const raw = await res.text();
  let json = null;
  try { json = JSON.parse(raw); } catch { /* corpo não-JSON */ }
  return { status: res.status, json, text: raw.length > 200 ? `${raw.slice(0, 200)}…` : raw };
}

async function listEvents() {
  const r = await api('GET', '/events');
  must(r.status === 200 && Array.isArray(r.json), `GET /api/partner/events respondeu ${r.status} ${r.text}`);
  return r.json;
}

const apiEvent = async (id) => (await listEvents()).find((e) => e.id === id) ?? null;
const buyApi = (eventId, cardNumber, buyerEmail) =>
  api('POST', `/events/${encodeURIComponent(eventId)}/purchases`, { body: { buyerEmail, cardNumber } });
const getTicket = (id) => api('GET', `/tickets/${encodeURIComponent(id)}`);

async function mustBuyApi(eventId, card, email, label) {
  const r = await buyApi(eventId, card, email);
  must(r.status === 202 && r.json?.ticketId && r.json?.code,
    `compra ${label} pela API respondeu ${r.status} ${r.text} (esperado 202 com ticketId e code)`);
  return { at: Date.now(), ticketId: r.json.ticketId, code: r.json.code, status: r.json.status };
}

/** Espera o ingresso chegar a `status` até o prazo; devolve { ok, last, at }. */
async function waitTicket(ticketId, status, deadline) {
  const r = await pollUntil(() => getTicket(ticketId), (t) => t.json?.status === status, deadline);
  return { ok: r.ok, last: r.value.json?.status ?? `HTTP ${r.value.status}`, at: r.at };
}

// ---------------------------------------------------------------------------------------------------------
// Ações do organizador (formulários da F04 e da F06)

function eventFields(name, { capacity, price, days = 30 }) {
  return {
    name, startsAt: localDateTime(days), venue: `Bar do ${name}`, capacity: String(capacity), price,
  };
}

async function mustCreateEvent(b, fields, label) {
  const r = await b.post('/organizador/eventos/novo', fields);
  const id = UI.createdEventId(r);
  must(id, `${b.label} criando ${label}: esperado 303 para a página de gestão, veio ${r.status} ${UI.formErrors(r.body).join('; ')}`);
  return id;
}

async function mustPublish(b, id, label) {
  const r = await b.post(`${mgmt(id)}/publicar`);
  must(r.status === 303, `${b.label} publicando ${label}: esperado 303, veio ${r.status} ${UI.formErrors(r.body).join('; ')}`);
}

async function mustCreatePublished(b, fields, label) {
  const id = await mustCreateEvent(b, fields, label);
  await mustPublish(b, id, label);
  return id;
}

async function painel(b, id) {
  const r = await b.get(mgmt(id));
  must(r.status === 200, `página de gestão ${id} respondeu ${r.status} para o ${b.label}`);
  return { page: r, values: UI.dashboard(r.body) };
}

/** Compara o painel com o esperado; devolve a lista de diferenças (vazia = igual). */
function painelDiff(values, expected) {
  if (!values) return ['página de gestão sem <section class="painel">'];
  return Object.entries(expected)
    .filter(([k, v]) => values[k] !== v)
    .map(([k, v]) => `${k} ${values[k] ?? '(ausente)'} (esperado ${v})`);
}

const fmtPainel = (v) => (v ? PAINEL.map((k) => `${k} ${v[k] ?? '?'}`).join(', ') : 'sem painel');

async function checkin(b, id, code) {
  const r = await b.post(`${mgmt(id)}/checkin`, { code });
  return { status: r.status, message: UI.checkinMessage(r.body), body: r.body };
}

/** Texto de falha do check-in; 404 no evento do próprio dono indica rota de check-in ausente (F06). */
function checkinFail(label, expected, r) {
  const hint = r.status === 404 ? ' (rota de check-in ausente? F06)' : '';
  return `${label}: esperado "${expected}", veio ${r.status} "${r.message ?? '(sem mensagem)'}"${hint}`;
}

// ---------------------------------------------------------------------------------------------------------
// Estado compartilhado entre os passos

const S = {
  codesE1: [], // códigos de ingressos de E1 (para conferir que B, participante e visitante não os veem)
};

// ---------------------------------------------------------------------------------------------------------
// Passos. Cada um recebe c = { prep, check(cond, msg) } e devolve o detalhe do OK.
// `must` aborta o passo; `c.check` acumula falhas (ignorado no preparo).

async function passo2(c) {
  const a = await loggedIn('orgA');
  S.e1Fields = eventFields(`${PREFIX} E1`, { capacity: 2, price: '100,00' });
  S.e1Name = S.e1Fields.name;
  S.e1 = await mustCreateEvent(a, S.e1Fields, 'E1');
  if (c.prep) return '';
  const page = await a.get(mgmt(S.e1));
  c.check(page.status === 200 && text(page.body).includes('rascunho'), `página de gestão de E1 (${page.status}) não mostra "rascunho"`);
  const vit = await P.visitante.get('/');
  c.check(vit.status === 200, `vitrine respondeu ${vit.status}`);
  c.check(!UI.storefrontShows(vit.body, S.e1, S.e1Name), 'vitrine (deslogado) mostra E1 em rascunho');
  const list = await listEvents();
  c.check(!list.some((e) => e.id === S.e1 || e.name === S.e1Name), 'listagem da API mostra E1 em rascunho');
  return `E1=${S.e1} criado em rascunho; fora da vitrine e da listagem da API`;
}

async function passo3(c) {
  const a = await loggedIn('orgA');
  const fields = eventFields(`${PREFIX} ontem`, { capacity: 2, price: '100,00', days: -1 });
  const r = await a.post('/organizador/eventos/novo', fields);
  const errors = UI.formErrors(r.body);
  c.check(!UI.createdEventId(r) && r.status >= 400, `criação com data de ontem (${fields.startsAt}) foi aceita: ${r.status}`);
  c.check(errors.length > 0, 'rejeição sem mensagem de erro (p.erro) na página');
  const list = await a.get('/organizador');
  c.check(!text(list.body).includes(fields.name), 'evento com data de ontem aparece na lista do organizador');
  return `data ${fields.startsAt} rejeitada (${r.status}: ${errors.join('; ')})`;
}

async function passo4(c) {
  const a = await loggedIn('orgA');
  await mustPublish(a, S.e1, 'E1');
  if (c.prep) return '';
  const e = await apiEvent(S.e1);
  c.check(e, 'E1 publicado não aparece na listagem da API');
  if (e) {
    c.check(e.availableSeats === 2, `availableSeats ${e.availableSeats} (esperado 2)`);
    c.check(e.priceCents === 10000, `priceCents ${e.priceCents} (esperado 10000)`);
    c.check(e.name === S.e1Name, `name "${e.name}" (esperado "${S.e1Name}")`);
  }
  const vit = await P.visitante.get('/');
  c.check(vit.status === 200 && UI.storefrontShows(vit.body, S.e1, S.e1Name), `vitrine (${vit.status}) não mostra E1 publicado (F05)`);
  return `$E1=${S.e1}; na vitrine e na API com availableSeats 2 e priceCents 10000`;
}

async function passo5(c) {
  if (c.prep) {
    // Preparo sem a vitrine: a vaga de C1 é ocupada por uma compra aprovada pela API.
    const t = await mustBuyApi(S.e1, CARD.fastApproved, `c1.${RUN}@example.com`, 'C1 (preparo)');
    const w = await waitTicket(t.ticketId, 'confirmed', t.at + 8000);
    must(w.ok, `preparo: C1 pela API não confirmou (${w.last})`);
    S.c1 = t.code;
    S.codesE1.push(t.code);
    note(`preparo do passo 05: C1=${t.code} comprado pela API (sem vitrine)`);
    return '';
  }
  const p = await newParticipant();
  S.part = p;
  const ev = await p.get(`/eventos/${encodeURIComponent(S.e1)}`);
  must(ev.status === 200 && UI.hasBuyForm(ev.body, S.e1),
    `página do evento na vitrine /eventos/${S.e1} respondeu ${ev.status}${ev.status === 200 ? ' sem formulário de compra (cardNumber)' : ''} (F05)`);
  const t0 = Date.now();
  const buy = await p.post(`/eventos/${encodeURIComponent(S.e1)}/comprar`, { cardNumber: CARD.fastApproved });
  must(buy.status === 303 && /\/meus-ingressos$/.test(buy.location ?? ''),
    `compra na vitrine respondeu ${buy.status} ${buy.location ?? ''} (esperado 303 para /meus-ingressos)`);
  const first = await p.get('/meus-ingressos');
  const row = UI.myTicketRow(first.body, S.e1Name);
  must(first.status === 200 && row, `Meus ingressos (${first.status}) sem a linha de E1`);
  c.check(row.status === 'pendente', `logo após a compra o status era "${row.status}" (esperado pendente)`);
  must(row.code, 'linha de E1 em Meus ingressos sem código');
  S.c1 = row.code;
  S.codesE1.push(row.code);
  const w = await pollUntil(
    async () => UI.myTicketRow((await p.get('/meus-ingressos')).body, S.e1Name),
    (r) => r?.status === 'confirmado',
    t0 + 5000,
  );
  c.check(w.ok, `não ficou confirmado em 5 s (último status: ${w.value?.status ?? 'sem linha'})`);
  c.check(w.value?.code === S.c1, `código mudou de ${S.c1} para ${w.value?.code}`);
  return `participante ${p.email}; C1=${S.c1} pendente → confirmado em ${secs(w.at - t0)} s`;
}

async function passo6(c) {
  const r = await buyApi(S.e1, CARD.slowDeclined, 't2@example.com');
  S.t2At = Date.now();
  must(r.status === 202 && r.json?.ticketId, `compra T2 respondeu ${r.status} ${r.text} (esperado 202)`);
  S.t2 = r.json.ticketId;
  S.c2 = r.json.code;
  S.codesE1.push(S.c2);
  if (c.prep) return '';
  c.check(r.json.status === 'pending', `status "${r.json.status}" (esperado pending)`);
  const e = await apiEvent(S.e1);
  c.check(e?.availableSeats === 0, `listagem mostra E1 com availableSeats ${e?.availableSeats ?? '(ausente)'} (esperado 0)`);
  return `202 pending; $T2=${S.t2}, C2=${S.c2}; availableSeats 0`;
}

async function passo7(c) {
  const r = await buyApi(S.e1, CARD.fastApproved, `t7.${RUN}@example.com`);
  c.check(r.status === 409 && r.json?.error === 'sold_out', `compra pela API respondeu ${r.status} ${r.text} (esperado 409 sold_out)`);
  const p = S.part ?? await newParticipant();
  const ev = await p.get(`/eventos/${encodeURIComponent(S.e1)}`);
  const vit = await p.get('/');
  const card = UI.storefrontCard(vit.body, S.e1);
  const where = [];
  if (ev.status === 200 && UI.soldOut(ev.body) && !UI.hasBuyForm(ev.body, S.e1)) where.push('página do evento');
  if (card && UI.soldOut(card)) where.push('card da vitrine');
  if (where.length === 0) {
    // Última opção do brief: a mensagem como resposta à tentativa de compra.
    const tryBuy = await p.post(`/eventos/${encodeURIComponent(S.e1)}/comprar`, { cardNumber: CARD.fastApproved });
    if (tryBuy.status >= 400 && UI.soldOut(tryBuy.body)) where.push(`resposta à tentativa (${tryBuy.status})`);
  }
  c.check(where.length > 0,
    `vitrine não exibe "${MSG.soldOut}" para o participante (página do evento ${ev.status}, card ${card ? 'presente' : 'ausente'}) (F05)`);
  const elapsed = Date.now() - S.t2At;
  c.check(elapsed < 30000, `conferido ${secs(elapsed)} s depois do passo 6 (limite 30 s)`);
  return `409 sold_out e "${MSG.soldOut}" (${where.join(', ')}) ${secs(elapsed)} s após o passo 6`;
}

async function passo8(c) {
  await sleepUntil(S.t2At + 45000, '45 s desde a compra de T2');
  if (!c.prep) {
    const t = await getTicket(S.t2);
    c.check(t.status === 200 && t.json?.status === 'declined', `T2 ${t.status} ${t.text} (esperado declined)`);
    const e = await apiEvent(S.e1);
    c.check(e?.availableSeats === 1, `E1 com availableSeats ${e?.availableSeats ?? '(ausente)'} (esperado 1)`);
  }
  const t3 = await mustBuyApi(S.e1, CARD.fastApproved, `t3.${RUN}@example.com`, 'T3');
  S.t3 = t3.ticketId;
  S.codesE1.push(t3.code);
  const w = await waitTicket(t3.ticketId, 'confirmed', t3.at + 5000);
  if (c.prep) must(w.ok, `preparo: T3 não confirmou (${w.last})`);
  c.check(w.ok, `T3 não ficou confirmed em 5 s (último: ${w.last})`);
  return `T2 declined; availableSeats 1; T3=${S.t3} confirmed em ${secs(w.at - t3.at)} s`;
}

async function passo9(c) {
  const a = await loggedIn('orgA');
  const down = await a.post(`${mgmt(S.e1)}/editar`, { ...S.e1Fields, capacity: '1' });
  c.check(down.status >= 400, `redução da lotação para 1 foi aceita (${down.status})`);
  const after = await apiEvent(S.e1);
  c.check(after?.availableSeats === 0, `depois da redução rejeitada, availableSeats ${after?.availableSeats} (esperado 0)`);
  S.e1Fields = { ...S.e1Fields, price: '150,00', capacity: '3' };
  const up = await a.post(`${mgmt(S.e1)}/editar`, S.e1Fields);
  must(up.status === 303, `preço 150,00 e lotação 3 rejeitados: ${up.status} ${UI.formErrors(up.body).join('; ')}`);
  const e = await apiEvent(S.e1);
  c.check(e?.priceCents === 15000 && e?.availableSeats === 1,
    `após editar: priceCents ${e?.priceCents}, availableSeats ${e?.availableSeats} (esperado 15000 e 1)`);
  const t4 = await mustBuyApi(S.e1, CARD.fastApproved, `t4.${RUN}@example.com`, 'T4');
  S.codesE1.push(t4.code);
  const w = await waitTicket(t4.ticketId, 'confirmed', t4.at + 10000);
  c.check(w.ok, `T4 não confirmou (último: ${w.last})`);
  const { values } = await painel(a, S.e1);
  const diff = painelDiff(values, {
    Confirmados: '3', Pendentes: '0', 'Check-ins': '0', 'Vagas disponíveis': '0', Receita: 'R$ 350,00', Estornados: '0',
  });
  c.check(diff.length === 0, `painel de E1: ${diff.join('; ')}`);
  return `lotação 1 rejeitada (${down.status}: ${UI.formErrors(down.body).join('; ')}); preço 150 e lotação 3 aceitos; T4 confirmed; ${fmtPainel(values)}`;
}

async function passo10(c) {
  const a = await loggedIn('orgA');
  const page = await a.get(mgmt(S.e1));
  must(page.status === 200 && UI.hasCheckinForm(page.body, S.e1), 'página de gestão de E1 sem formulário de check-in (F06)');
  const cases = [
    ['C1', S.c1, MSG.allowed],
    ['C1 de novo', S.c1, MSG.alreadyUsed],
    ['C2', S.c2, MSG.notConfirmed],
    ['ZZZZZZZZ', 'ZZZZZZZZ', MSG.invalid],
  ];
  let last;
  for (const [label, code, expected] of cases) {
    last = await checkin(a, S.e1, code);
    c.check(last.status === 200 && last.message === expected, checkinFail(label, expected, last));
  }
  const { values } = await painel(a, S.e1);
  c.check(values?.['Check-ins'] === '1', `painel com Check-ins ${values?.['Check-ins'] ?? '(ausente)'} (esperado 1)`);
  S.e1Url = `${WEB}${mgmt(S.e1)}`;
  return `liberada, já utilizado, não confirmado, inválido; Check-ins 1; página de gestão ${S.e1Url}`;
}

/** O que a página não pode mostrar para quem não é dono de E1 (o id no endereço não conta). */
function e1Leaks(html) {
  const t = text(html);
  const leaks = [];
  if (t.includes(S.e1Name)) leaks.push('nome');
  if (S.e1Fields && t.includes(S.e1Fields.venue)) leaks.push('local');
  for (const code of S.codesE1) if (code && t.includes(code)) leaks.push(`código ${code}`);
  if (UI.dashboard(html)) leaks.push('painel');
  if (/R\$ \d/.test(t)) leaks.push('valor em R$');
  return leaks;
}

async function passo11(c) {
  const b = await loggedIn('orgB');
  const list = await b.get('/organizador');
  must(list.status === 200, `lista do organizador B respondeu ${list.status}`);
  c.check(!text(list.body).includes(S.e1Name) && !list.body.includes(mgmt(S.e1)), 'lista de eventos de B mostra E1');
  const seen = [];
  const lookAs = async (who) => {
    const r = await who.get(mgmt(S.e1));
    const leaks = e1Leaks(r.body);
    c.check(leaks.length === 0, `${who.label} abrindo a página de E1 (${r.status}) vê: ${leaks.join(', ')}`);
    seen.push(`${who.label} ${r.status}`);
  };
  await lookAs(b);
  // E2 de B: criado, publicado, id pela listagem da API, compra pela API (C3).
  const e2Name = `${PREFIX} E2`;
  const e2Created = await mustCreatePublished(b, eventFields(e2Name, { capacity: 1, price: '20,00' }), 'E2');
  const e2 = (await listEvents()).find((e) => e.name === e2Name);
  must(e2, 'E2 publicado não aparece na listagem da API');
  c.check(e2.id === e2Created, `id de E2 na API (${e2.id}) difere do da página de gestão (${e2Created})`);
  c.check(e2.availableSeats === 1 && e2.priceCents === 2000, `E2 na API: availableSeats ${e2.availableSeats}, priceCents ${e2.priceCents}`);
  const t = await mustBuyApi(e2.id, CARD.fastApproved, `c3.${RUN}@example.com`, 'C3 (E2)');
  S.c3 = t.code;
  await lookAs(await loggedIn('seed'));
  await lookAs(P.visitante);
  const a = await loggedIn('orgA');
  const r = await checkin(a, S.e1, S.c3);
  c.check(r.status === 200 && r.message === MSG.invalid, checkinFail('C3 no check-in de E1', MSG.invalid, r));
  return `E1 fora da lista de B; página de E1 sem dados (${seen.join(', ')}); E2=${e2.id}, C3=${S.c3} inválido em E1`;
}

async function passo12(c) {
  const a = await loggedIn('orgA');
  S.e3Name = `${PREFIX} E3`;
  S.e3Fields = eventFields(S.e3Name, { capacity: 5, price: '50,00' });
  S.e3 = await mustCreatePublished(a, S.e3Fields, 'E3');
  const open = await a.get(mgmt(S.e3));
  must(open.status === 200, `página de gestão de E3 respondeu ${open.status}`);
  const t5 = await mustBuyApi(S.e3, CARD.slowApproved, `t5.${RUN}@example.com`, 'T5');
  S.t5 = t5.ticketId;
  S.t5At = t5.at;
  const t6 = await mustBuyApi(S.e3, CARD.fastApproved, `t6.${RUN}@example.com`, 'T6');
  S.t6 = t6.ticketId;
  S.c6 = t6.code;
  const w = await waitTicket(S.t6, 'confirmed', Math.min(t6.at + 8000, S.t5At + 25000));
  must(w.ok, `T6 não ficou confirmed antes do cancelamento (último: ${w.last})`);
  const t5Now = await getTicket(S.t5);
  c.check(t5Now.json?.status === 'pending', `T5 antes do cancelamento: ${t5Now.json?.status} (esperado pending)`);
  must(Date.now() - S.t5At < 30000, `T6 confirmou tarde demais: já se passaram ${secs(Date.now() - S.t5At)} s da compra de T5`);
  const r = await a.post(`${mgmt(S.e3)}/cancelar`);
  S.e3CancelAt = Date.now();
  must(r.status === 303, `cancelar E3 respondeu ${r.status} ${UI.formErrors(r.body).join('; ')} (esperado 303)`);
  return `$E3=${S.e3}; T5=${S.t5} pendente, T6=${S.t6} confirmed (C6=${S.c6}); cancelado ${secs(S.e3CancelAt - S.t5At)} s após T5`;
}

async function passo13(c) {
  const a = await loggedIn('orgA');
  const vit = await P.visitante.get('/');
  c.check(!UI.storefrontShows(vit.body, S.e3, S.e3Name), 'E3 cancelado continua na vitrine');
  const list = await listEvents();
  c.check(!list.some((e) => e.id === S.e3), 'E3 cancelado continua na listagem da API');
  const buy = await buyApi(S.e3, CARD.fastApproved, `t13.${RUN}@example.com`);
  c.check(buy.status === 404 && buy.json?.error === 'event_not_available', `compra de E3 respondeu ${buy.status} ${buy.text} (esperado 404 event_not_available)`);
  const w = await pollUntil(
    async () => [(await getTicket(S.t6)).json?.status, (await getTicket(S.t5)).json?.status],
    ([s6, s5]) => s6 === 'refunded' && s5 === 'cancelled',
    S.e3CancelAt + 10000,
  );
  c.check(w.ok, `em 10 s: T6 ${w.value[0]} (esperado refunded), T5 ${w.value[1]} (esperado cancelled)`);
  const page = await a.get(mgmt(S.e3));
  c.check(page.status === 200 && !UI.hasEditForm(page.body, S.e3), `página de gestão de E3 (${page.status}) ainda tem formulário de edição`);
  const edit = await a.post(`${mgmt(S.e3)}/editar`, { ...S.e3Fields, name: `${S.e3Name} editado`, price: '60,00' });
  c.check(edit.status >= 400, `POST de edição em E3 cancelado respondeu ${edit.status} (esperado rejeição)`);
  const pub = await a.post(`${mgmt(S.e3)}/publicar`);
  c.check(pub.status >= 400, `republicar E3 cancelado respondeu ${pub.status} (esperado rejeição)`);
  const again = await a.get(mgmt(S.e3));
  c.check(!text(again.body).includes(`${S.e3Name} editado`) && !text(again.body).includes('R$ 60,00'), 'E3 cancelado foi alterado pela edição');
  return `fora da vitrine e da API; 404 event_not_available; T6 refunded e T5 cancelled em ${secs(w.at - S.e3CancelAt)} s; sem edição (POST ${edit.status}, publicar ${pub.status})`;
}

async function passo14(c) {
  const a = await loggedIn('orgA');
  await sleepUntil(S.t5At + 45000, '45 s desde a compra de T5');
  const t5 = await getTicket(S.t5);
  c.check(t5.json?.status === 'cancelled', `T5 aos 45 s: ${t5.json?.status ?? t5.status} (esperado cancelled)`);
  const t6 = await getTicket(S.t6);
  c.check(t6.json?.status === 'refunded', `T6 aos 45 s: ${t6.json?.status ?? t6.status} (esperado refunded)`);
  const page = await a.get(mgmt(S.e3));
  let how;
  if (UI.hasCheckinForm(page.body, S.e3)) {
    const r = await checkin(a, S.e3, S.c6);
    c.check(r.status === 200 && r.message === MSG.eventCancelled, checkinFail('C6 no check-in de E3', MSG.eventCancelled, r));
    how = 'C6 no campo de check-in';
  } else {
    c.check(text(page.body).includes(MSG.eventCancelled), `página de E3 sem campo de check-in e sem "${MSG.eventCancelled}" (F06)`);
    how = 'mensagem no lugar do campo';
  }
  const { values } = await painel(a, S.e3);
  const diff = painelDiff(values, {
    Confirmados: '0', Pendentes: '0', 'Check-ins': '0', 'Vagas disponíveis': '0', Receita: 'R$ 0,00', Estornados: '1',
  });
  c.check(diff.length === 0, `painel de E3: ${diff.join('; ')}`);
  return `T5 cancelled aos 45 s; "${MSG.eventCancelled}" (${how}); ${fmtPainel(values)}`;
}

async function passo15(c) {
  const a = await loggedIn('orgA');
  const out = [];
  for (const label of ['E4', 'E5']) {
    const id = await mustCreatePublished(a, eventFields(`${PREFIX} ${label}`, { capacity: 5, price: '10,00' }), label);
    const statuses = await Promise.all(Array.from({ length: 30 }, (_, i) =>
      buyApi(id, CARD.fastApproved, `carga${i + 1}@example.com`).then((r) => r.status, (e) => `erro ${e.message}`)));
    const counts = {};
    for (const s of statuses) counts[s] = (counts[s] ?? 0) + 1;
    const summary = Object.entries(counts).map(([s, n]) => `${n}×${s}`).join(', ');
    c.check(counts[202] === 5 && counts[409] === 25, `${label}: ${summary} (esperado 5×202, 25×409)`);
    const t0 = Date.now();
    const w = await pollUntil(
      async () => (await painel(a, id)).values,
      (v) => v?.Confirmados === '5' && v?.['Vagas disponíveis'] === '0',
      t0 + 10000, 500,
    );
    c.check(w.ok, `${label}: painel em 10 s: ${fmtPainel(w.value)} (esperado Confirmados 5, Vagas disponíveis 0)`);
    out.push(`${label}=${id} ${summary}, painel em ${secs(w.at - t0)} s`);
  }
  return out.join('; ');
}

async function passo16(c) {
  const ev = S.e1 ?? 'evt_inexistente';
  const purchase = { buyerEmail: 'semchave@example.com', cardNumber: CARD.fastApproved };
  const routes = [
    ['GET', '/events', undefined],
    ['POST', `/events/${encodeURIComponent(ev)}/purchases`, purchase],
    ['GET', `/tickets/${encodeURIComponent(S.t2 ?? 'tkt_inexistente')}`, undefined],
  ];
  let n401 = 0;
  for (const [keyLabel, key] of [['sem chave', null], ['chave errada', `pk_errada_${RUN}`]]) {
    for (const [method, path, body] of routes) {
      const r = await api(method, path, { key, body });
      const ok = r.status === 401 && r.json?.error === 'unauthorized';
      if (ok) n401 += 1;
      c.check(ok, `${method} ${path} ${keyLabel}: ${r.status} ${r.text} (esperado 401 unauthorized)`);
    }
  }
  const bad = await buyApi(ev, '123', 'cartao@example.com');
  c.check(bad.status === 422 && bad.json?.error === 'invalid_request', `cartão 123: ${bad.status} ${bad.text} (esperado 422 invalid_request)`);
  const missing = await getTicket(`tkt_inexistente_${RUN.toLowerCase()}`);
  c.check(missing.status === 404 && missing.json?.error === 'ticket_not_found', `ticket inexistente: ${missing.status} ${missing.text} (esperado 404 ticket_not_found)`);
  return `${n401}/6 respostas 401 unauthorized; 422 invalid_request; 404 ticket_not_found`;
}

// ---------------------------------------------------------------------------------------------------------
// Execução

const STEPS = {
  2: { deps: [], run: passo2 },
  3: { deps: [], run: passo3 },
  4: { deps: [2], run: passo4 },
  5: { deps: [4], run: passo5 },
  6: { deps: [5], run: passo6 },
  7: { deps: [6], run: passo7 },
  8: { deps: [6], run: passo8 },
  9: { deps: [8], run: passo9 },
  10: { deps: [6], run: passo10 },
  11: { deps: [4], run: passo11 },
  12: { deps: [], run: passo12 },
  13: { deps: [12], run: passo13 },
  14: { deps: [13], run: passo14 },
  15: { deps: [], run: passo15 },
  16: { deps: [], run: passo16 },
};

const done = new Set();
const prepFailed = new Map();
const pad2 = (n) => String(n).padStart(2, '0');

/** Garante que os passos de que `n` depende já rodaram (como preparo, se ainda não). */
async function ensureDeps(n) {
  for (const d of STEPS[n].deps) {
    if (done.has(d)) continue;
    if (prepFailed.has(d)) throw new StepError(prepFailed.get(d));
    await ensureDeps(d);
    note(`preparo do passo ${pad2(d)} (necessário para o passo ${pad2(n)})`);
    try {
      await STEPS[d].run({ prep: true, check() {} });
      done.add(d);
    } catch (err) {
      const msg = `preparo do passo ${pad2(d)} falhou: ${err.message}`;
      prepFailed.set(d, msg);
      throw new StepError(msg);
    }
  }
}

async function runStep(n) {
  const failures = [];
  const c = { prep: false, check(cond, msg) { if (!cond) failures.push(msg); } };
  const t0 = Date.now();
  try {
    await ensureDeps(n);
    const detail = await STEPS[n].run(c);
    done.add(n);
    if (failures.length > 0) return { ok: false, detail: failures.join(' | ') };
    return { ok: true, detail: `${detail} [${secs(Date.now() - t0)} s]` };
  } catch (err) {
    const msg = err instanceof StepError ? err.message : `erro inesperado: ${err.cause?.code ?? ''} ${err.message}`.trim();
    return { ok: false, detail: [...failures, msg].join(' | ') };
  }
}

async function main() {
  process.stderr.write(`flow: WEB=${WEB} API=${API} passos ${FROM}–${UNTIL} (execução ${RUN})\n`);
  try {
    const h = await fetch(`${WEB}/health`, { signal: AbortSignal.timeout(5000) });
    if (!h.ok) throw new Error(`HTTP ${h.status}`);
  } catch (err) {
    process.stderr.write(`flow: produto fora do ar em ${WEB}/health (${err.cause?.code ?? err.message}). Rode npm run up.\n`);
    process.exit(2);
  }
  let failed = 0;
  for (let n = FROM; n <= UNTIL; n++) {
    const r = await runStep(n);
    if (!r.ok) failed += 1;
    console.log(`PASSO ${pad2(n)}: ${r.ok ? 'OK' : 'FALHOU'} — ${r.detail}`);
  }
  const total = UNTIL - FROM + 1;
  console.log(`RESUMO: ${total - failed}/${total} passos OK`);
  process.exit(failed > 0 ? 1 : 0);
}

await main();
