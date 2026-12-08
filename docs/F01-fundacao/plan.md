# Plano: F01 Fundação e harness

> As etapas 1 e 2 constroem o próprio `npm run gates`: o critério de pronto delas é o comando indicado na
> etapa. Da etapa 2 em diante, toda etapa termina com `npm run gates` verde antes do commit.

## Etapa 1 — `check-artifacts`
- Arquivos: `scripts/check-artifacts.mjs` (reaproveita `scripts/lib/common.mjs`: `contractIds`,
  `parseReport`, `readState`), script `check-artifacts` no `package.json`.
- Conferências da spec, seção 5 (PRD, pastas, mapa de cobertura, relatórios, `state.json`, atribuição;
  `--final`). Tolerante: só confere o que existe; `--final` exige tudo. Ignora arquivos não rastreados
  `docs/*/eval-draft-*` e `docs/*/eval-evidence-*`.
- Testes: execução manual registrada no commit — `node scripts/check-artifacts.mjs` (código 0 com esta pasta
  `docs/F01-fundacao/`); num clone temporário em `.runs/`, apagar a linha `AC-F01-07` do mapa → código 1
  citando `AC-F01-07`; commit vazio com `Co-Authored-By` → código 1; `--final` → código 1 citando as features
  pendentes.
- Pronto quando: os quatro resultados acima batem, e um `eval-draft-x.md` e uma pasta `eval-evidence-x/` não
  rastreados em `docs/F01-fundacao/` não mudam o resultado.
- Commit: `feat(F01): check-artifacts tolerante e modo --final`

## Etapa 2 — Toolchain, schema e gates em container
- Arquivos: `package.json` (dependências exatas, scripts), `package-lock.json`, `tsconfig.json`,
  `tsconfig.build.json`, `eslint.config.mjs` (camadas + `process.env`), `vitest.config.ts` (projetos
  `unit`, `integration`, `concurrency`), `drizzle.config.ts`, `Dockerfile` (quatro estágios),
  `.dockerignore`, `compose.gates.yaml`, `scripts/lib/compose.mjs`, `scripts/gates.mjs`,
  `scripts/gates-inner.mjs`, `src/config/env.ts`, `src/db/schema.ts`, `src/db/client.ts`,
  `src/db/migrate.ts`, `src/db/migrations/0000_inicial.sql` (+ `meta/`), `src/domain/messages.ts`.
- Testes: `tests/unit/messages.test.ts`; `tests/integration/global-setup.ts`, `tests/integration/schema.test.ts`
  (migration duas vezes sem erro e CHECKs); `tests/concurrency/schema-occupied.test.ts` (placeholder da F03,
  ver spec 7); `tests/helpers/db.ts`.
- Pronto quando: `npm run gates` verde, com `<== gate <nome>: ok` para os seis gates e uma linha `Tests  N
  passed` por projeto vitest; `npm run gates -- --only unit` roda só o unit; nenhum container `<projeto>-gates`
  sobra depois.
- Commit: `feat(F01): toolchain, schema completo e gates em container`

## Etapa 3 — Domínio puro e helper `html`
- Arquivos: `src/domain/money.ts`, `dates.ts`, `ids.ts`, `ticket-code.ts`, `password.ts`, `src/http/html.ts`,
  `src/http/layout.ts`.
- Testes: `tests/unit/money.test.ts`, `dates.test.ts`, `ids.test.ts`, `ticket-code.test.ts`,
  `password.test.ts`, `html.test.ts` (casos da spec 7).
- Pronto quando: `npm run gates` verde; lint acusa erro se um arquivo de `src/domain/` importar `pg`,
  `drizzle-orm`, `fastify` ou `../db/…` (conferir uma vez localmente e desfazer).
- Commit: `feat(F01): utilitários de domínio e template html com escape`

## Etapa 4 — App, seed, fixtures e imagem do produto
- Arquivos: `src/http/app.ts`, `src/http/routes/health.ts`, `src/http/routes/storefront.ts` (provisório),
  `src/db/seed.ts`, `src/sales/cancel.ts`, `src/sales/gateway-worker.ts` (vazio), `src/main.ts`,
  `src/cli/seed.ts`, `src/cli/fixture.ts`, `src/cli/fixture-commands.ts`, `docker-compose.yml`, estágio
  `runtime` conferido no `Dockerfile`.
- Testes: `tests/integration/migrate-seed.test.ts`, `http.test.ts`, `fixture.test.ts`, `cancel.test.ts`.
- Pronto quando: `npm run gates` verde; `docker compose up -d --build` seguido de `curl` em `/health` responde
  `200 {"status":"ok"}` na porta publicada (conferência manual, depois `docker compose down -v`).
- Commit: `feat(F01): app com health, seed idempotente e CLI de fixtures`

## Etapa 5 — Scripts do host: up, down, seed, fixture
- Arquivos: `scripts/up.mjs`, `scripts/down.mjs`, `scripts/seed.mjs`, `scripts/fixture.mjs`,
  `.env.example`; `down.mjs` e `gates.mjs` usam `lib/compose.mjs` para o nome do projeto, a porta e o override
  dos gates.
- Testes: sem teste automatizado novo (scripts do host não rodam no container); conferência pelo contrato na
  etapa 7. Lint cobre `scripts/`.
- Pronto quando: `npm run gates` verde; `npm run up` imprime `WEB=`, `API=`, `PROJECT=`, `KEY=` e as contas;
  segundo `npm run up` é inofensivo; `npm run seed` duas vezes com código 0; `npm run -s fixture -- event
  --capacity 2 --price-cents 10000 --status published` imprime o JSON; `npm run down` termina com `down ok` e
  sem container dos dois projetos. Testar também com `CATRACA_PORT` e `COMPOSE_PROJECT_NAME` pelo shell, sem
  `.env`, e com `CATRACA_PORT=0` (o `up` imprime a porta efêmera real e o `down` confere essa porta).
- Commit: `feat(F01): scripts up, down, seed e fixture`

## Etapa 6 — Documentação
- Arquivos: `AGENTS.md` (comandos reais: `up`, `down`, `gates` com `-- --only`, `seed`, `fixture` com os dois
  subcomandos, `check-artifacts`; remover a nota "implementados pela F01"; mapa dos artefatos mantido),
  `README.md` (seção "Como rodar": pré-requisitos, `npm run up`/`down`/`gates`, primeira subida mais lenta,
  `CATRACA_PORT` para porta ocupada; seção "Endereços": usar o que o `up` imprime, padrão 4300).
  `CLAUDE.md` continua só com `@AGENTS.md`.
- Testes: nenhum novo; `check-artifacts` continua verde.
- Pronto quando: `npm run gates` verde; todo `npm run <script>` citado em `AGENTS.md` existe no
  `package.json`.
- Commit: `docs(F01): comandos reais no AGENTS.md e no README`

## Etapa 7 — Autochecagem do contrato
- `npm run down`; `npm run up`; exercitar cada item de `docs/F01-fundacao/contract.md` como o avaliador faria,
  inclusive os clones de `ENV-UP-01`, `ENV-NOKEY-01` e `ENV-GATES-02` (procedimento da skill evaluator:
  original derrubado, cópia opcional do ajuste local, `CATRACA_PORT=0`) e os clones sem Docker de
  `ENV-ART-01` e `ENV-ART-02`, com o `env.sh` e os comandos longos em segundo plano como o avaliador faz; anotar resultado em
  `.runs/F01/impl-report.md`; `npm run down` no fim (original e clones).
- Commit: só se algo mudou (`fix(F01): ...`, com teste de regressão quando couber).
