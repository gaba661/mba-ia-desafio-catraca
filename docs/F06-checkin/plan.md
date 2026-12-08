# Plano: F06 Check-in

Escopo de arquivos (wave 4, em paralelo com a F05): `src/domain/checkin.ts`, `src/events/checkin.ts`,
`src/http/routes/checkin-section.ts` e os três arquivos de teste abaixo. Nenhuma migration e nenhuma mudança em
`src/http/app.ts`, `src/http/routes/organizer.ts`, `src/http/layout.ts`, `src/http/routes/storefront.ts`,
`src/domain/messages.ts`, `src/sales/**`, `src/events/dashboard.ts`, `src/db/**`, `scripts/**`, `README.md` ou
`AGENTS.md` (o plugin `checkinRoutes` já está registrado pela F04). Detalhes em `spec.md`; comportamento prometido
em `contract.md`.

## Etapa 1 — Decisão pura do check-in
- Arquivos: `src/domain/checkin.ts` (`decideCheckin`, `CHECKIN_MESSAGE`, `CheckinOutcome`, `CheckinTicket`).
- Testes: `tests/unit/checkin.test.ts` (tabela exaustiva da spec, seção 7; `CHECKIN_MESSAGE` igual a `CHECKIN`;
  `normalizeTicketCode`).
- Pronto quando: `npm run gates` verde; a ordem de R10 vale em todas as combinações (outro evento sempre
  `invalid`, evento cancelado antes de status, status antes de check-in); nenhum import de banco/HTTP (lint).
- Commit: `feat(F06): decisão do check-in na ordem de R10`

## Etapa 2 — Serviço com trava do evento e marcação atômica
- Arquivos: `src/events/checkin.ts` (`checkInByCode`).
- Testes: parte de serviço de `tests/integration/checkin.test.ts` (dono → `not_found`; cinco resultados;
  normalização; código vazio, 300 caracteres, `' OR '1'='1` e id de ingresso → `invalid`; outro evento do mesmo e
  de outro dono sem marcar; `checked_in_at` gravado uma vez; evento cancelado; `checkInvariants` vazio);
  `tests/concurrency/checkin-race.test.ts` (20 rodadas de 10 check-ins simultâneos → 1 `allowed`; 20 rodadas de
  check-in × cancelamento coerentes).
- Pronto quando: `npm run gates` verde; `npm run gates -- --only concurrency` verde três vezes seguidas; a consulta
  do evento leva `organizer_id` e `FOR UPDATE`; o `UPDATE` tem `status = 'confirmed' AND checked_in_at IS NULL`.
- Commit: `feat(F06): serviço de check-in com marcação atômica`

## Etapa 3 — Seção e rota na página de gestão
- Arquivos: `src/http/routes/checkin-section.ts` (`renderCheckinSection` com formulário e resultado;
  `POST /organizador/eventos/:id/checkin` em `checkinRoutes`, reusando `sendManagementPage` e `sendNotFound`).
- Testes: parte HTTP de `tests/integration/checkin.test.ts` (`inject()`: formulário no `GET` em rascunho, publicado
  e cancelado, sem nenhum dos cinco textos; cada mensagem uma vez na resposta `200`; painel Check-ins + 1 com
  Confirmados igual; `GET /api/partner/tickets/:id` com `checkedIn: true`; B no evento de A com corpo idêntico ao
  do id inexistente e nada gravado; participante `403`; visitante `302`).
- Pronto quando: `npm run gates` verde; com `npm run up`, A compra pela API, faz o check-in na página de gestão e
  vê `Entrada liberada`, depois `Ingresso já utilizado`; a página de gestão continua com cada rótulo do painel uma
  vez; suítes da F03 e da F04 seguem verdes.
- Commit: `feat(F06): campo de check-in na página de gestão`

## Etapa 4 — Autochecagem do contrato
- `npm run up`; exercitar cada item de `contract.md` como o avaliador faria (com `env.sh`, `lim`, `chk`, esperas
  reais de 10 s e 45 s, rajada de check-ins); `GATE-F06-01` sozinho no fim; anotar resultado por item em
  `.runs/F06/impl-report.md`; `npm run down`.
- Commit: só se algo mudou (`fix(F06): …`, com teste de regressão).
