# Spec: F01 Fundação e harness

- PRD: `docs/prd.md` (seção 4, F01; critérios AC-F01-01 a 07) · Arquitetura: `docs/arquitetura.md` (seções 1, 2, 3, 5 e 6)
- Provê: comandos `npm run up`, `npm run down`, `npm run gates`; imagem e compose; schema completo e migrations;
  seed idempotente (organizador A, organizador B, participante, chave de parceiro); layout HTML base e helper
  `html`; `/health`; configuração por ambiente; CLI de fixtures (`npm run fixture -- event …`,
  `cancel-event …`); `AGENTS.md`, `CLAUDE.md`, `docs/state.json`, `check-artifacts`.
- Consome: nada.
- Regras: nenhuma `Rnn` nos critérios da F01. O schema já carrega as garantias de R01 (CHECKs de lotação e
  preço), R02 (status único), R05/R07 (`occupied` com CHECK) e R11 (fixture `cancel-event`), que as features
  seguintes exercitam.
- CX atribuído à F01: nenhum (CX-01 e CX-02 consomem a F01, mas os contratos são da F02 e da F03).

## 1. Visão técnica

A F01 entrega o esqueleto que todas as outras features usam: um app Fastify em TypeScript que, ao subir,
pega uma trava consultiva no Postgres, aplica a migration inicial (todas as tabelas da arquitetura), roda a
seed e serve HTTP (`/health` e uma página inicial provisória com o layout). Em volta dele, o harness: imagem
multi-stage, `docker-compose.yml` do produto, `compose.gates.yaml` dos gates e scripts Node só com stdlib
(`up`, `down`, `gates`, `seed`, `fixture`, `check-artifacts`) que rodam iguais em Linux e macOS sem
`npm install` no host. Também nascem os utilitários puros de domínio (mensagens do brief, dinheiro, datas,
IDs, código de ingresso, hash de senha) com testes, e as três suítes de teste (unit, integration,
concurrency) já executadas pelos gates.

## 2. Impacto na arquitetura

Arquivos novos (raiz):
- `package.json` (reescrito: dependências e scripts), `package-lock.json`, `tsconfig.json`,
  `tsconfig.build.json`, `eslint.config.mjs`, `vitest.config.ts`, `drizzle.config.ts`
- `Dockerfile`, `.dockerignore`, `docker-compose.yml`, `compose.gates.yaml`, `.env.example`

Scripts do host (`scripts/`, Node `.mjs`, só stdlib):
- `up.mjs`, `down.mjs`, `gates.mjs`, `gates-inner.mjs` (roda dentro do container de gates), `seed.mjs`,
  `fixture.mjs`, `check-artifacts.mjs`, `lib/compose.mjs` (nome do projeto, porta, chamadas ao compose)

Código (`src/`):
- `main.ts` — entrada do processo do app (trava, migration, seed, HTTP, worker, desligamento)
- `config/env.ts` — único lugar com `process.env`
- `db/schema.ts`, `db/client.ts`, `db/migrate.ts`, `db/seed.ts`, `db/migrations/0000_inicial.sql` (+ `meta/`)
- `domain/messages.ts`, `domain/money.ts`, `domain/dates.ts`, `domain/ids.ts`, `domain/ticket-code.ts`,
  `domain/password.ts`
- `sales/cancel.ts` (`cancelEvent`, usado pelo fixture `cancel-event`), `sales/gateway-worker.ts` (ponto de
  extensão vazio; a F03 implementa)
- `http/app.ts`, `http/html.ts`, `http/layout.ts`, `http/routes/health.ts`, `http/routes/storefront.ts`
  (página inicial provisória; a F05 substitui)
- `cli/seed.ts`, `cli/fixture.ts` (entradas), `cli/fixture-commands.ts` (parse e execução, testável)

Testes (`tests/`): `unit/`, `integration/`, `concurrency/`, `helpers/`.

Arquivos alterados: `AGENTS.md` (comandos reais, sem a nota "até a F01"), `README.md` (seções "Como rodar" e
"Endereços" com o que a F01 entrega). `.gitignore` já cobre `.env`, `.runs/`, `dist/`, `node_modules/`.

Dependências novas (versões exatas, sem `^`, `package-lock.json` commitado; `engines.node: ">=22"`):

| Pacote | Versão | Tipo | Por quê |
|---|---|---|---|
| `typescript` | 5.9.3 | dev | `typescript-eslint` 8.75 exige `<6.1.0`; `npm i typescript` traria a 7.x |
| `fastify` | 5.12.8 | prod | HTTP, `inject()` nos testes |
| `@fastify/cookie` | 11.1.5 | prod | sessão por cookie (F02) |
| `@fastify/formbody` | 9.0.2 | prod | formulários HTML |
| `drizzle-orm` | 0.45.4 | prod | schema tipado, UPDATE condicional coluna × coluna, migrator |
| `pg` | 8.23.1 | prod | driver Postgres |
| `zod` | 4.6.7 | prod | validação de ambiente, corpo da API e formulários |
| `drizzle-kit` | 0.31.11 | dev | gera a migration SQL a partir do schema |
| `vitest` | 5.1.2 | dev | testes com `projects` unit/integration/concurrency |
| `eslint` | 10.16.0 | dev | lint `--max-warnings=0` |
| `typescript-eslint` | 8.75.0 | dev | regras TS |
| `@eslint/js` | 10.0.1 | dev | regras base |
| `tsx` | 4.23.15 | dev | rodar TS sem build no container de gates (se precisar) |
| `@types/node` | 24.x (a última 24.x publicada, fixada exata) | dev | tipos do Node 24 |
| `@types/pg` | 8.23.1 | dev | tipos do driver |

O lock é gerado com `npm install --package-lock-only` (no host ou num container `node:24-slim`) e conferido
por `npm ci` no build da imagem.

## 3. Decisões técnicas

| Decisão | Escolha | Por quê | Alternativa descartada |
|---|---|---|---|
| Migration e seed | No processo do app (`main.ts`), dentro de `pg_advisory_lock` | Um serviço só; duas réplicas ou `npm run seed` simultâneo não correm | Serviço one-shot no compose com `depends_on: service_completed_successfully` (varia entre versões do Compose) |
| Espera da subida | `up.mjs` consulta `/health` do host a cada 1 s por até 180 s | Independe de `docker compose up --wait` | `--wait` (comportamento muda entre versões) |
| Nome do projeto e porta nos scripts | `docker compose config --format json` (campo `name` e porta publicada do `app`) e `docker compose port app 3000` | Respeita `.env`, `COMPOSE_PROJECT_NAME` do shell e `name:` sem reimplementar a precedência do Compose | Ler `.env` à mão (erra quando a variável vem do shell) |
| Projeto dos gates | `-p <projeto>-gates -f compose.gates.yaml` (+ `-f compose.gates.override.yaml` se existir) | Gates nunca colidem com o produto de pé nem com outro worktree | Mesmo projeto do produto (o `down` dos gates derrubaria o produto) |
| `--only` dentro do container | `scripts/gates-inner.mjs` recebe a lista e roda os passos na ordem | Um comando só no `compose run`, marcadores uniformes na saída | `gates:inner` como cadeia `&&` no `package.json` (não aceita `--only`) |
| Código na imagem de gates | `COPY` no alvo `dev` | Sem bind mount: nada de permissão diferente entre Linux e macOS | Bind mount do repositório |
| Banco dos gates | `db-test` com `tmpfs` em `/var/lib/postgresql`, sem porta no host | Rápido e descartável; nada vaza para o host | Banco do produto (testes sujariam a seed) |
| Suítes de teste | `vitest` com `test.projects` inline: `unit`, `integration`, `concurrency`; integration e concurrency com `fileParallelism: false` e `globalSetup` que aplica a migration | Um config, três projetos chamados pelos gates em ordem | Três arquivos de config |
| Teste de concorrência da F01 | Teste real e pequeno no schema: 30 UPDATEs condicionais simultâneos em `events.occupied` com lotação 5 → exatamente 5 linhas afetadas; UPDATE que passaria da lotação falha com `23514` | A suíte precisa existir e rodar já na F01 (AC-F01-04); prova a segunda barreira de R07 | Teste vazio; a F03 acrescenta `burst.test.ts` e `mixed.test.ts` e pode remover este |
| Camadas | `no-restricted-imports` por pasta no `eslint.config.mjs`; `no-restricted-properties` para `process.env` fora de `src/config/env.ts` | Regra de `AGENTS.md` vira erro de lint | Revisão manual |
| Hash de senha | `domain/password.ts` com `scrypt` (stdlib), formato `scrypt$<N>$<r>$<p>$<salt base64>$<hash base64>`, `N` vindo de `SCRYPT_N` (padrão 16384, gates 1024) | A seed precisa gravar hash já na F01; a F02 reaproveita no login; formato autodescritivo permite conferir de fora | bcrypt/argon2 (dependência nativa) |
| `cancelEvent` | Nasce na F01 em `sales/cancel.ts`, exatamente como `docs/arquitetura.md` 4.3 (duas instruções numa transação) | O fixture `cancel-event` faz parte do que a F01 provê e precisa já ter o comportamento final quando a F03 criar ingressos | Fixture com SQL próprio só no evento (a F03 teria de trocar depois) |
| Worker | `sales/gateway-worker.ts` com `startGatewayWorker(db)` que não faz nada; `main.ts` chama só se `WORKER_ENABLED` | Ponto de extensão estável; a F03 preenche sem tocar em `main.ts` | Deixar `main.ts` sem gancho (a F03 e a F02 mexeriam no mesmo arquivo na wave 2) |
| Página inicial | `GET /` provisório em `http/routes/storefront.ts` com o layout e o texto `Catraca` | `ENV-UP-01` precisa de uma página HTML; o arquivo já é o da vitrine, que a F05 substitui | Rota em arquivo separado (conflito de rota `/` na F05) |
| Saída do `up` | Linhas `CHAVE=valor` (`WEB=`, `API=`, `PROJECT=`, `KEY=`) + bloco legível com as credenciais | O avaliador e os agentes extraem com `grep '^WEB='`; nada de porta decorada | Só texto livre |
| Credenciais no `up.mjs` | Constantes no script, iguais ao README e a `src/db/seed.ts` | O script do host não importa TS | Ler do banco (exigiria `psql` no host) |
| IDs | `<prefixo>_` + 12 caracteres de `abcdefghijklmnopqrstuvwxyz234567` (`crypto.randomInt`); prefixos `usr`, `evt`, `tkt`, `ptn` (chave de parceiro) | Strings, como a API exige; legíveis em log | UUID (longo para URL e para o avaliador) |
| Banco do produto | `POSTGRES_USER/PASSWORD/DB = catraca` fixos no compose | Banco só na rede interna do compose, sem porta no host; não é segredo externo | Senha gerada (exigiria `.env` obrigatório, contra AC-F01-06) |

## 4. Componentes

### Configuração e banco
- `loadEnv(source = process.env): Env` (`config/env.ts`) — valida com `zod`: `DATABASE_URL` (obrigatória),
  `PORT` (3000), `HOST` (`0.0.0.0`), `GATEWAY_DELAY_SCALE` (1, número > 0), `WORKER_ENABLED` (`true`;
  `false`/`0` desliga), `SCRYPT_N` (16384, potência de 2 ≥ 1024), `NODE_ENV`. Erro lista as variáveis
  inválidas e encerra com código 1.
- `createPool(env): Pool`, `createDb(pool): Db` (`db/client.ts`) — `pg.Pool` com `max: 20`,
  `connectionTimeoutMillis: 5000`; `drizzle(pool, { schema })`; exporta o tipo `Db` e `pingDb(db)`
  (`SELECT 1`, usado pelo `/health`).
- `withStartupLock(pool, fn)` (`db/migrate.ts`) — `pg_advisory_lock(727274)` numa conexão dedicada,
  executa `fn`, `pg_advisory_unlock` no `finally`.
- `migrate(db)` — `drizzle-orm/node-postgres/migrator` com a pasta resolvida a partir do próprio arquivo
  (`../../src/db/migrations`, que vale tanto para `src/db/` quanto para `dist/db/`).
- `runSeed(db, env): { users: 3, partnerKeys: 1 }` (`db/seed.ts`) — `INSERT … ON CONFLICT (email) DO UPDATE SET
  name, role, password_hash`; chave com `ON CONFLICT (key_hash) DO NOTHING`. Contas e chave são as do README
  (seção Credenciais), nomes `Organizador A`, `Organizador B`, `Participante`, chave `Parceiro demo`.
  Re-rodar restaura nome, papel e senha das três contas.

### Domínio puro (sem I/O, sem import de `db`, `sales`, `events`, `http`)
- `messages.ts` — constantes com os textos do brief e códigos de erro (lista na seção 5).
- `money.ts` — `parseReais(input): number | null` (aceita `100`, `100,00`, `100.00`, `100,5`; regex
  `^\d{1,7}([.,]\d{1,2})?$`; rejeita vazio, negativo, zero, separador de milhar);
  `formatCents(cents): string` → `R$ 350,00`, `R$ 1.234,56`, `R$ 0,00` (espaço comum U+0020, sem `Intl`).
- `dates.ts` — `parseLocalDateTime('2026-12-15T21:00'): Date | null` (interpreta como `-03:00`);
  `toIsoOffset(date)` → `2026-12-15T21:00:00-03:00`; `formatDateTime(date)` → `15/12/2026 21:00`
  (`Intl.DateTimeFormat` com `timeZone: 'America/Sao_Paulo'`); `toDatetimeLocal(date)` → `2026-12-15T21:00`;
  `isFuture(date, now)`.
- `ids.ts` — `newId(prefix: 'usr' | 'evt' | 'tkt' | 'ptn'): string`; `isId(prefix, value)`.
- `ticket-code.ts` — `newTicketCode()` (8 caracteres de `ABCDEFGHJKMNPQRSTUVWXYZ23456789`);
  `normalizeTicketCode(input)` (`trim` + maiúsculas).
- `password.ts` — `hashPassword(plain, n)`, `verifyPassword(plain, stored): boolean` (`timingSafeEqual`).

### Vendas (mínimo da F01)
- `cancelEvent(db, eventId): Promise<boolean>` (`sales/cancel.ts`) — transação de `docs/arquitetura.md` 4.3:
  `UPDATE events SET status='cancelled', cancelled_at=now(), occupied=0, updated_at=now() WHERE id=$1 AND
  status='published' RETURNING id`; se voltou linha, `UPDATE tickets SET status = CASE status WHEN 'confirmed'
  THEN 'refunded' ELSE 'cancelled' END, updated_at=now() WHERE event_id=$1 AND status IN
  ('confirmed','pending')`. Devolve `true` se cancelou. A F03 assume a função (testes com worker e resposta
  tardia) e não a duplica.
- `startGatewayWorker(db): { stop(): Promise<void> }` (`sales/gateway-worker.ts`) — vazio na F01.

### HTTP
- `buildApp({ db, env, logger? }): FastifyInstance` (`http/app.ts`) — registra `@fastify/cookie` (sem
  segredo), `@fastify/formbody`, `routes/health.ts`, `routes/storefront.ts`. As features seguintes registram
  as rotas delas aqui.
- `html` (`http/html.ts`) — template tag: escapa `& < > " '` em toda interpolação; arrays são concatenados;
  valor `SafeHtml` (resultado de outro `html` ou de `raw()`) não é escapado de novo; `null`/`undefined`/`false`
  viram vazio.
- `layout({ title, body, user? }): SafeHtml` (`http/layout.ts`) — documento completo: `<!doctype html>`,
  `<html lang="pt-BR">`, `<meta charset="utf-8">`, `<title>{title} — Catraca</title>`, cabeçalho com
  `Catraca` linkando `/` e um `<nav>` vazio que a F02 preenche conforme o papel. CSS mínimo inline, sem
  `text-transform`.
- `sendHtml(reply, status, page)` — `Content-Type: text/html; charset=utf-8` e `Cache-Control: no-store`.

### Processo e CLI
- `main.ts` — `loadEnv` → `createPool` → `withStartupLock(migrate + runSeed)` → `buildApp().listen` →
  `startGatewayWorker` se `WORKER_ENABLED` → em `SIGTERM`/`SIGINT`: para o worker, fecha o app, encerra o pool,
  sai com 0.
- `cli/seed.ts` — `withStartupLock(runSeed)`, imprime `seed ok: 3 contas, 1 chave de parceiro`, sai 0.
- `cli/fixture-commands.ts` — `runFixture(db, argv): Promise<{ code, stdout, stderr }>`; `cli/fixture.ts`
  só abre o pool, chama, imprime e sai com o código.

### Scripts do host
- `lib/compose.mjs` — `composeConfig()` (JSON de `docker compose config --format json`), `projectName()`,
  `publishedPort()`, `gatesArgs()` (`-p <projeto>-gates -f compose.gates.yaml` e o override se existir),
  `dockerOk()`.
- `up.mjs`, `down.mjs`, `gates.mjs`, `gates-inner.mjs`, `seed.mjs`, `fixture.mjs`, `check-artifacts.mjs` —
  comportamento na seção 5.

## 5. Contratos de borda

### Rotas HTTP
- `GET /health` → `200` `{"status":"ok"}` (depois de `pingDb`); banco inacessível → `503`
  `{"status":"error"}`. `Cache-Control: no-store`.
- `GET /` (provisório) → `200`, `text/html; charset=utf-8`, `Cache-Control: no-store`, página com o layout e
  o texto `Catraca`.
- Qualquer outra rota → `404` padrão do Fastify (as features registram as suas).

### `src/domain/messages.ts` (literais do brief; teste compara um a um)
- Vitrine: `Ingressos esgotados`.
- Check-in (ordem de R10): `Ingresso inválido para este evento`, `Evento cancelado`, `Ingresso não confirmado`,
  `Ingresso já utilizado`, `Entrada liberada`.
- Painel (R12): `Confirmados`, `Pendentes`, `Check-ins`, `Vagas disponíveis`, `Receita`, `Estornados`.
- Rótulos de status: `pending` → `pendente`, `confirmed` → `confirmado`, `declined` → `recusado`,
  `cancelled` → `cancelado`, `refunded` → `estornado`.
- Erros da API: `unauthorized`, `invalid_request`, `event_not_available`, `sold_out`, `ticket_not_found`.
- Textos do PRD e da arquitetura usados pelas features: `E-mail ou senha inválidos`,
  `Acesso restrito a organizadores`, `Evento não encontrado`,
  `Lotação não pode ficar menor que as vagas ocupadas`, `Cartão inválido`.

### Comandos
- `npm run up` (`scripts/up.mjs`) — confere `docker info` (falha: `Docker não está rodando` e código 1);
  `docker compose up -d --build`; porta por `docker compose port app 3000`; consulta
  `http://127.0.0.1:<porta>/health` a cada 1 s por até 180 s. Falha: `docker compose logs --tail 60` e código
  1 (porta ocupada: mensagem sugerindo `CATRACA_PORT=4310 npm run up`). Sucesso, código 0 e:
  ```
  Catraca de pé (projeto <nome>)
  WEB=http://localhost:<porta>
  API=http://localhost:<porta>
  PROJECT=<nome>
  KEY=pk_catraca_demo_7f3a9c2e51d84b06
  Contas da seed (README, Credenciais):
    Organizador A  org.a@catraca.test / organizador-a-123
    Organizador B  org.b@catraca.test / organizador-b-123
    Participante   participante@catraca.test / participante-123
  ```
  Rodar com o ambiente já de pé é inofensivo (mesma saída, código 0). **Requisito:** funciona com
  `CATRACA_PORT=0` (porta efêmera escolhida pelo Docker; usada nos clones da avaliação): a porta impressa é
  sempre a real, lida de `docker compose port app 3000`, nunca de `CATRACA_PORT`.
- `npm run down` (`scripts/down.mjs`) — `docker compose down -v --remove-orphans` no produto e
  `docker compose <gatesArgs> down -v --remove-orphans` nos gates; confere `docker ps -a --filter
  label=com.docker.compose.project=<nome>` e `<nome>-gates` vazios e que a porta publicada não aceita conexão
  (TCP, 2 s). A porta conferida é a real, lida com `docker compose port app 3000` **antes** de derrubar (com
  `CATRACA_PORT=0` a configuração não diz a porta); sem `app` de pé, usa a porta da configuração se for
  diferente de 0, senão pula essa conferência. Sucesso: `down ok: nenhum container de <nome> nem <nome>-gates; porta <porta> sem resposta`,
  código 0; sobrou algo: lista o que sobrou, código 1. Sem nada de pé: código 0.
- `npm run gates [-- --only <g>[,<g>…]]` (`scripts/gates.mjs`) — gates válidos, nesta ordem: `artifacts`,
  `lint`, `typecheck`, `unit`, `integration`, `concurrency`. `artifacts` roda no host
  (`node scripts/check-artifacts.mjs`); os demais em `docker compose <gatesArgs> build gates` +
  `run --rm -T gates npm run gates:inner -- --only <lista>` (sem TTY: a saída sai igual em primeiro e em
  segundo plano); o projeto de gates é derrubado sempre (`finally`,
  `down -v --remove-orphans`). Para no primeiro erro. Cada passo imprime `==> gate <nome>` e, ao passar,
  `<== gate <nome>: ok`; no fim, `gates: ok (<lista>)` e código 0, ou `gates: falhou em <nome>` e código ≠ 0.
  Gate desconhecido: código 2 com a lista dos válidos. Se a lista não pede nenhum gate de container, nenhum
  container é criado.
- `scripts/gates-inner.mjs` (no container, via `npm run gates:inner`) — executa `npm run lint`
  (`eslint . --max-warnings=0`), `npm run typecheck` (`tsc --noEmit`), `npm run test:unit`,
  `test:integration`, `test:concurrency` (`vitest run --project <p>`, reporter padrão, que imprime a linha de
  resumo `Tests  N passed`). Projeto vitest sem nenhum teste é erro (sem `--passWithNoTests`).
- `npm run seed` (`scripts/seed.mjs`) — `docker compose exec -T app node dist/cli/seed.js`; app fora do ar:
  `ambiente fora do ar: rode npm run up` e código 1.
- `npm run fixture -- <subcomando>` (`scripts/fixture.mjs`) — `docker compose exec -T app node
  dist/cli/fixture.js <args>`, repassando saída e código. A última linha do stdout é um JSON.
  - `event [--organizer <email>] --capacity <N> --price-cents <N> --status draft|published|cancelled
    [--name <texto>] [--venue <texto>] [--starts-at <ISO com offset>]`. Padrões: organizador
    `org.a@catraca.test`, nome `Fixture <8 caracteres>`, local `Local de teste`, início daqui a 7 dias
    (hora cheia). `published` grava `published_at`; `cancelled` grava `published_at`, `cancelled_at` e
    `occupied = 0`. Saída: `{"id":"evt_…","organizerEmail":"…","name":"…","venue":"…","startsAt":"…-03:00",
    "capacity":N,"priceCents":N,"status":"…"}`.
  - `cancel-event <eventId>` → chama `cancelEvent`. Saída `{"id":"evt_…","status":"<status final>",
    "changed":true|false}`, código 0 (evento em rascunho ou já cancelado: `changed:false`, nada muda).
    Inexistente: `{"error":"event_not_found"}`, código 1.
  - Erros de argumento (lotação < 1 ou não inteira, preço ≤ 0, status fora da lista, `--starts-at` no passado
    ou inválido, organizador inexistente ou que não é organizador, subcomando desconhecido): mensagem em
    stderr, código ≠ 0, nada gravado.
- `node scripts/check-artifacts.mjs [--final]` — imprime uma linha por verificação (`ok …` ou
  `FALHA …: <detalhe com o ID ou arquivo>`) e o total; código 0 sem falhas, 1 com falhas. Confere só o que
  existe. **Requisito:** ignora arquivos não rastreados pelo git em `docs/*/eval-draft-*` e
  `docs/*/eval-evidence-*` (o avaliador os cria dentro de `docs/` durante a avaliação, e os gates rodam nesse
  meio-tempo); relatórios e evidências só contam depois de commitados. Conferências:
  - PRD: tabela de features com todas as features de `state.json`; `R01`…`R13` citadas; para cada aresta de
    `depends_on` no `state.json`, ao menos uma linha CX com `Fa→Fb`; coluna "Contrato" de cada CX aponta
    feature existente.
  - Por feature de `state.json`: pasta do campo `folder`; se a pasta existe (ou o status é diferente de
    `pending`), exige `spec.md`, `plan.md` e `contract.md`.
  - Contrato: IDs dos cabeçalhos `` #### `ID` `` únicos; no "Mapa de cobertura", uma linha para cada
    `AC-Fxx-nn` da feature no PRD e cada CX cuja coluna Contrato é a feature; todo ID citado no mapa existe;
    todo item aparece no mapa; toda `Rnn` citada nos critérios da feature aparece em algum item. Linhas do mapa
    que não começam com `AC-`/`CX-` são aceitas (ex.: o que a feature provê).
  - Cada `eval-report-*.md`: bloco de proveniência (`Data`, `Commit avaliado`, `Ferramenta`, `Modelo`,
    `Sessão`, `Contrato`, `Veredito`); exatamente um `**Veredito:**` por item do contrato na versão do commit
    do relatório; evidências citadas existem; `git log --follow` com **um único commit**; commit avaliado
    ancestral do commit do relatório.
  - `state.json`: status no conjunto `pending|specified|in_progress|evaluating|done|failed`; `done` exige
    `latest_report` existente, `verdict: "aprovado"`, relatório `APROVADO` e `evaluated_commit` igual ao do
    relatório; `failed` exige `failure_reason`.
  - Nenhuma mensagem de commit em `HEAD` casa `co-authored-by|claude-session|generated with|noreply@anthropic`
    (sem diferenciar maiúsculas).
  - `--final`: todas as features `done`; último relatório de cada uma aprovado; README com as seções
    `Como rodar`, `Endereços`, `Credenciais`, `Mapa dos artefatos`, `Decisões`, sem marcador
    "*(preenchido ao longo das waves)*" nem "*(a preencher)*"; toda feature de wave com mais de uma feature
    com `pr` preenchido e o link no README.

### Compose e imagem
- `docker-compose.yml`: `name: catraca`, sem `version:` nem `container_name`. `db`: `postgres:18-alpine`,
  `POSTGRES_USER/PASSWORD/DB=catraca`, volume `pgdata:/var/lib/postgresql`, healthcheck `pg_isready -U catraca
  -d catraca`, sem `ports`. `app`: `build: { context: ., target: runtime }`, `depends_on: db: condition:
  service_healthy`, `ports: ["${CATRACA_PORT:-4300}:3000"]`, `environment` só com
  `DATABASE_URL=postgres://catraca:catraca@db:5432/catraca` e `GATEWAY_DELAY_SCALE=${GATEWAY_DELAY_SCALE:-1}`,
  healthcheck `node -e "fetch('http://127.0.0.1:3000/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"`
  (intervalo 5 s, `start_period` 30 s). Nenhuma variável sem padrão: `docker compose config` sem `.env` não
  avisa variável ausente.
- `compose.gates.yaml` (sem `name:`; o projeto vem do `-p`): `db-test` (`postgres:18-alpine`, `tmpfs:
  /var/lib/postgresql`, healthcheck, sem porta) e `gates` (`build: { context: ., target: dev }`,
  `depends_on: db-test: condition: service_healthy`, `DATABASE_URL=postgres://catraca:catraca@db-test:5432/catraca`,
  `GATEWAY_DELAY_SCALE=0.01`, `SCRYPT_N=1024`, `command: npm run gates:inner`).
- `Dockerfile` (`node:24-slim`): `deps` (`COPY package*.json` + `npm ci`), `dev` (deps + `COPY . .`), `build`
  (`npm run build` → `tsc -p tsconfig.build.json`, saída `dist/`), `runtime` (`npm ci --omit=dev`, `dist/`,
  `src/db/migrations/`, `ENV NODE_ENV=production`, `USER node`, `CMD ["node","dist/main.js"]`).
- `.dockerignore`: `node_modules`, `dist`, `coverage`, `.git`, `.runs`, `docs`, `.claude`, `.env`, `.env.*`,
  `docker-compose.override.yml`, `compose.gates.override.yaml`, `playwright-report`, `test-results`.
- `.env.example`: só comentários com `COMPOSE_PROJECT_NAME=catraca` e `CATRACA_PORT=4300` (ambos opcionais).
- Ajuste local opcional (fora do git, `.git/info/exclude`): `.env`, `docker-compose.override.yml` (lido
  automaticamente pelo Compose do produto) e `compose.gates.override.yaml` (acrescentado pelo `gates.mjs` e
  pelo `down.mjs` se existir). Sem eles, tudo funciona com os padrões (porta 4300, rede padrão do Docker).

### Scripts do `package.json`
`up`, `down`, `gates`, `gates:inner`, `seed`, `fixture`, `check-artifacts`, `build`, `lint`, `typecheck`,
`test:unit`, `test:integration`, `test:concurrency`, `db:generate` (`drizzle-kit generate`), e os que já
existem: `state`, `evaluate`, `cycle`, `worktree`.

## 6. Dados

Migration única `src/db/migrations/0000_inicial.sql`, gerada por `drizzle-kit generate --name inicial` a partir
de `db/schema.ts`, com todas as tabelas de `docs/arquitetura.md` 3:

- `users(id text pk, name text not null, email text not null unique, password_hash text not null, role text not
  null check (role in ('participant','organizer')), created_at timestamptz not null default now())` +
  `check (email = lower(email))`.
- `sessions(id text pk, user_id text not null fk users, expires_at timestamptz not null, created_at …)`;
  índice `(user_id)`.
- `partner_keys(id text pk, name text not null, key_hash text not null unique, created_at …)`.
- `events(id text pk, organizer_id text not null fk users, name text not null, starts_at timestamptz not null,
  venue text not null, capacity integer not null check (capacity >= 1), price_cents integer not null check
  (price_cents > 0), status text not null default 'draft' check (status in ('draft','published','cancelled')),
  occupied integer not null default 0, check (occupied >= 0 and occupied <= capacity), published_at
  timestamptz, cancelled_at timestamptz, created_at …, updated_at …)`; índices `(organizer_id)`, `(status)`.
- `tickets(id text pk, event_id text not null fk events, code text not null unique, status text not null check
  (status in ('pending','confirmed','declined','cancelled','refunded')), channel text not null check (channel
  in ('web','partner')), user_id text null fk users, buyer_email text, price_cents integer not null,
  checked_in_at timestamptz, created_at …, updated_at …)`; índices `(event_id, status)`, `(user_id)`.
- `gateway_requests(id bigserial pk, ticket_id text not null unique fk tickets, outcome text not null check
  (outcome in ('approved','declined')), respond_at timestamptz not null, status text not null default
  'scheduled' check (status in ('scheduled','delivered')), applied boolean, delivered_at timestamptz,
  created_at …)`; índice `(status, respond_at)`.

Consultas críticas da F01:
- Seed: `INSERT INTO users (id, name, email, password_hash, role) VALUES (…) ON CONFLICT (email) DO UPDATE SET
  name = EXCLUDED.name, role = EXCLUDED.role, password_hash = EXCLUDED.password_hash` (o `id` só é gerado na
  inserção); `INSERT INTO partner_keys … ON CONFLICT (key_hash) DO NOTHING` com `key_hash = sha256(chave)`.
- Fixture `event`: `SELECT id FROM users WHERE email = lower($1) AND role = 'organizer'`; `INSERT INTO events …`.
- `cancelEvent`: condição `WHERE status = 'published'` (ver seção 4).

Invariantes que a F01 estabelece: I2 (`0 <= occupied <= capacity`) pelo CHECK; I1 vale trivialmente (nenhum
ingresso é criado pela F01; `cancelEvent` zera `occupied`).

## 7. Testes

- Unitários (`tests/unit/`):
  - `messages.test.ts`: cada literal da seção 5 comparado à string exata.
  - `money.test.ts`: `100`, `100,00`, `100.00`, `100,5` → 10000/10000/10000/10050; `0`, `-1`, `abc`, `1.000,00`,
    vazio → `null`; `formatCents(35000)` = `R$ 350,00` com espaço U+0020; `123456` → `R$ 1.234,56`; `0` → `R$ 0,00`.
  - `dates.test.ts`: `2026-12-15T21:00` ↔ `2026-12-16T00:00:00Z`; `toIsoOffset` com `-03:00`;
    `formatDateTime` `dd/MM/aaaa HH:mm`; entrada inválida → `null`; `isFuture`.
  - `ids.test.ts`: formato `^(usr|evt|tkt|ptn)_[a-z2-7]{12}$`; 10 000 IDs sem repetição.
  - `ticket-code.test.ts`: 8 caracteres do alfabeto, sem `0 O 1 I L`; `normalizeTicketCode(' k7q2m9xa ')` =
    `K7Q2M9XA`.
  - `password.test.ts`: hash no formato `scrypt$…`, verifica certo, recusa errado, salts diferentes.
  - `html.test.ts`: escape de `<script>&"'`, aninhamento sem escape duplo, `raw()`, arrays, `layout` com
    `<title>… — Catraca</title>`.
- Integração (`tests/integration/`, Postgres real do `db-test`, `globalSetup` aplica a migration com a trava):
  - `migrate-seed.test.ts`: `migrate` + `runSeed` duas vezes sem erro; 3 usuários da seed, 1 chave, papéis
    corretos, `verifyPassword` com as senhas do README; seed restaura papel alterado.
  - `schema.test.ts`: CHECKs recusam `capacity 0`, `price_cents 0`, status inválido, `occupied > capacity`,
    e-mail com maiúscula.
  - `http.test.ts`: `inject()` em `/health` (200 e corpo) e `/` (200, HTML, `Cache-Control: no-store`).
  - `fixture.test.ts`: `runFixture` para `event` (três status), `cancel-event` (publicado, rascunho, já
    cancelado, inexistente) e erros de argumento sem gravar nada.
  - `cancel.test.ts`: evento publicado com ingressos inseridos por SQL (um `confirmed`, um `pending`, um
    `declined`) → `refunded`, `cancelled`, `declined` intacto, `occupied = 0`; segunda chamada devolve `false`.
- Concorrência (`tests/concurrency/schema-occupied.test.ts`): evento com lotação 5; 30 UPDATEs
  `occupied = occupied + 1 WHERE id = $1 AND occupied < capacity` simultâneos pelo pool → exatamente 5 linhas
  afetadas e `occupied = 5`, 5 rodadas; UPDATE incondicional além da lotação falha com `23514`. **Placeholder
  da suíte:** a F03 acrescenta `burst.test.ts` (30 × 20 rodadas pela rota real) e `mixed.test.ts` e pode
  substituir este arquivo.
- Regressão: nenhuma feature consumida.
