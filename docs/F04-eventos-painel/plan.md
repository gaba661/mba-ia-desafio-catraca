# Plano: F04 Eventos do organizador e painel

Escopo de arquivos (wave 3, sozinha): `src/domain/event-rules.ts`, `src/events/**`,
`src/http/routes/organizer.ts`, `src/http/routes/checkin-section.ts`, CSS em `src/http/layout.ts` e `tests/**`.
Nenhuma migration, nenhuma mudança em `src/sales/**`, `src/db/**`, `scripts/**`, `src/http/app.ts`,
`src/http/guards.ts`, `README.md` ou `AGENTS.md`. Detalhes em `spec.md`; comportamento prometido em
`contract.md`.

## Etapa 1 — Regras puras do formulário de evento
- Arquivos: `src/domain/event-rules.ts` (`validateEventForm`, `parseCapacity`, `formValuesOf`,
  `EVENT_FORM_TEXT`, `EVENT_STATUS_LABEL`).
- Testes: `tests/unit/event-rules.test.ts` (casos da spec, seção 7).
- Pronto quando: `npm run gates` verde; `100`, `100,00` e `100.00` viram 10000; data igual ou anterior a `now`
  rejeitada; lotação fora de 1–1.000.000 ou não inteira rejeitada; nenhum import de banco/HTTP (lint).
- Commit: `feat(F04): regras puras do formulário de evento`

## Etapa 2 — Serviço da área de organizador e painel
- Arquivos: `src/events/organizer-events.ts` (`listOwnEvents`, `findOwnEvent`, `createDraftEvent`,
  `updateOwnEvent`, `publishOwnEvent`, `cancelOwnEvent`), `src/events/dashboard.ts` (`getDashboard`),
  `src/events/public-events.ts` (`findPublishedEvent`).
- Testes: `tests/integration/dashboard.test.ts`; parte de serviço de `tests/integration/organizer-events.test.ts`
  (dono em toda consulta, `UPDATE` condicional de lotação com `pending` e `confirmed`, publicar só de `draft`,
  cancelar delega para `cancelEvent`, nada parte de `cancelled`).
- Pronto quando: `npm run gates` verde; toda consulta de `organizer-events.ts`/`dashboard.ts` tem
  `organizer_id`; Receita soma `tickets.price_cents`; `checkInvariants` vazio no fim dos arquivos.
- Commit: `feat(F04): serviço de eventos do organizador e painel`

## Etapa 3 — Lotação atômica sob concorrência
- Arquivos: `tests/concurrency/capacity-edit.test.ts` (20 rodadas, 10 compras simultâneas + edição para 3).
- Pronto quando: `npm run gates -- --only concurrency` verde três vezes seguidas; resultado sempre (3, lotação 3)
  ou (5, lotação 5); `npm run gates` verde.
- Commit: `test(F04): edição de lotação concorrente com compras`

## Etapa 4 — Páginas: lista, criação e gestão
- Arquivos: `src/http/routes/organizer.ts` (rotas da spec, seção 5; `sendManagementPage`, `sendNotFound`,
  `dashboardHtml`), `src/http/routes/checkin-section.ts` (`renderCheckinSection` vazio, `checkinRoutes`
  vazio registrado depois do guard), CSS em `src/http/layout.ts`.
- Testes: parte HTTP de `tests/integration/organizer-events.test.ts` (`inject()`: criar, `422`, lista, página
  com as quatro áreas e os seis rótulos uma vez cada, editar, `409` de lotação, publicar, cancelar, página de
  cancelado sem formulários, POST direto em cancelado sem efeito, 404 idêntico para outro dono e inexistente em
  GET e POST, participante `403`, visitante `302`).
- Pronto quando: `npm run gates` verde; com `npm run up`, A cria, publica e vê o evento em
  `GET /api/partner/events`; B recebe `Evento não encontrado` na URL de A; suítes da F02 seguem verdes.
- Commit: `feat(F04): lista, criação e página de gestão com painel`

## Etapa 5 — Autochecagem do contrato
- `npm run up`; exercitar cada item de `contract.md` como o avaliador faria (com `env.sh`, `lim`, esperas
  reais de 10 s e 45 s, rajada do passo 15, página de cancelamento aberta antes das compras); `GATE-F04-01`
  sozinho no fim; anotar resultado por item em `.runs/F04/impl-report.md`; `npm run down`.
- Commit: só se algo mudou (`fix(F04): …`, com teste de regressão).
