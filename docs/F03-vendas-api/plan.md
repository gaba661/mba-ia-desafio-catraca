# Plano: F03 Motor de vendas e API de parceiros

Escopo de arquivos (wave 2, paralela à F02): `src/sales/**`, `src/http/routes/partner-api.ts`, a linha de
registro em `src/http/app.ts`, `tests/**` e três arquivos novos em `src/domain/`. Nenhuma migration, nenhuma
mudança em `scripts/`, `src/config/env.ts`, `src/main.ts`, `README.md` ou `AGENTS.md`. Detalhes de cada
peça em `spec.md`; comportamento prometido em `contract.md`.

## Etapa 1 — Regras puras: cartão, entrada da compra e vagas
- Arquivos: `src/domain/gateway-outcome.ts`, `src/domain/purchase-input.ts`, `src/domain/availability.ts`.
- Testes: `tests/unit/gateway-outcome.test.ts`, `tests/unit/purchase-input.test.ts`,
  `tests/unit/availability.test.ts` (casos da spec, seção 7).
- Pronto quando: `npm run gates` verde; os finais `0001`–`0004` e "outro" mapeiam como o brief; atrasos
  sempre dentro de 2000–3500 / 31000–37000 ms × escala; nenhum import de banco/HTTP em `domain/` (lint).
- Commit: `feat(F03): regras puras de cartão, entrada da compra e vagas`

## Etapa 2 — Compra atômica e gateway simulado
- Arquivos: `src/sales/gateway.ts` (`PaymentGateway`, `createSimulatedGateway`), `src/sales/purchase.ts`
  (`purchaseTicket`), `src/sales/availability.ts` (`listOnSaleEvents`, `getEventAvailability`),
  `src/sales/tickets.ts` (`findTicket`), `src/sales/invariants.ts` (`checkInvariants`),
  `tests/helpers/sales.ts`.
- Testes: `tests/integration/purchase.test.ts` (sucesso, preço gravado e preço novo só na compra seguinte,
  422/404/409 sem tocar no banco, 404 vence 409, colisão de código com SAVEPOINT, cartão não persistido).
- Pronto quando: `npm run gates` verde; `occupied` só muda pelo UPDATE condicional; cada ingresso tem um
  `gateway_requests` com `respond_at` no relógio do banco; `checkInvariants` vazio no fim do arquivo.
- Commit: `feat(F03): compra atômica com ingresso pendente e gateway simulado`

## Etapa 3 — Worker de respostas do gateway e cancelamento com resposta tardia
- Arquivos: `src/sales/gateway-worker.ts` (`processDueGatewayRequests`, `startGatewayWorker` com laço
  encadeado de 250 ms, `stop()` que espera o passo atual).
- Testes: `tests/integration/gateway-worker.test.ts` (confirma, recusa e devolve vaga, não entrega antes
  do vencimento, entrega vencidos depois de parado, `applied`), `tests/integration/cancel-worker.test.ts`
  (R11: `refunded`/`cancelled`, resposta tardia com `applied = false`, `occupied` continua 0).
- Pronto quando: `npm run gates` verde; `src/main.ts` continua chamando `startGatewayWorker(db)` sem mudança;
  nenhuma transição parte de `declined`, `cancelled` ou `refunded`; `checkInvariants` vazio nos dois arquivos.
- Commit: `feat(F03): worker de respostas do gateway com transição condicional`

## Etapa 4 — API de parceiros
- Arquivos: `src/sales/partner-keys.ts` (`isValidPartnerKey`), `src/http/routes/partner-api.ts` (hook
  `onRequest` de chave, `setErrorHandler` → 422, `setNotFoundHandler` JSON, três rotas),
  `src/http/app.ts` (registro com `prefix: '/api/partner'`).
- Testes: `tests/integration/partner-api.test.ts` (401 nas três rotas e em caminho desconhecido, 401 vence
  422, formatos exatos, 422 em cada corpo inválido, 422 → 404 → 409, consulta e `ticket_not_found`,
  `checkedIn` verdadeiro, ingresso de canal `web`).
- Pronto quando: `npm run gates` verde; `npm run up` + `curl -s -H "X-Api-Key: <KEY>" "$API/api/partner/events"`
  devolve `[]` ou a lista; as rotas HTML da F01 continuam iguais (`http.test.ts`).
- Commit: `feat(F03): API de parceiros com chave, ordem de erros e contrato fixo`

## Etapa 5 — Provas de concorrência
- Arquivos: `tests/concurrency/burst.test.ts` (rota real em porta efêmera, 30 × lotação 5, **20 rodadas
  como 20 testes**), `tests/concurrency/mixed.test.ts` (compras mistas com worker, edição de lotação por
  SQL condicional, cancelamentos, amostragem de `occupied`, I1/I2/I3 no fim).
- Testes: os dois arquivos; `schema-occupied.test.ts` da F01 continua.
- Pronto quando: `npm run gates -- --only concurrency` verde três vezes seguidas, com a linha
  `burst.test.ts (N tests)` com N ≥ 20 na saída (requisito da spec, seção 7); `npm run gates` verde.
- Commit: `test(F03): rajada HTTP real em 20 rodadas e teste misto de invariantes`

## Etapa 6 — Autochecagem do contrato
- `npm run up`; exercitar cada item de `contract.md` como o avaliador faria (com `env.sh`, limites de
  tempo e esperas reais de 29 s/45 s; rajada literal do passo 15 em eventos novos; `WRK-GW-04` com o
  container `app` parado; `E2E-LIMPO-01` num clone sem `.env`, com o original derrubado antes); anotar
  resultado por item em `.runs/F03/impl-report.md`; `npm run down`.
- Commit: só se algo mudou (`fix(F03): …`, com teste de regressão).
