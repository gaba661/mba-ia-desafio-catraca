# Plano: F05 Vitrine e Meus ingressos

Escopo de arquivos (wave 4, em paralelo com a F06): `src/sales/my-tickets.ts` (novo), `src/http/routes/storefront.ts`,
`src/http/routes/my-tickets.ts` (novo), duas linhas em `src/http/app.ts` e `tests/**` (arquivos novos; ajuste pontual
em teste existente só se ele conferia o texto provisório de `/`). Nenhuma migration, nenhuma mudança em
`src/http/routes/organizer.ts`, `src/http/routes/checkin-section.ts`, `src/http/layout.ts`, `src/domain/**`,
`src/sales/purchase.ts`, `src/sales/tickets.ts`, `src/db/**`, `scripts/**`, `README.md` ou `AGENTS.md`. Detalhes em
`spec.md`; comportamento prometido em `contract.md`.

## Etapa 1 — Consulta de Meus ingressos
- Arquivos: `src/sales/my-tickets.ts` (`listMyTickets`, tipo `MyTicket`).
- Testes: parte de serviço de `tests/integration/my-tickets.test.ts` (só `user_id` da conta; todos os status; evento
  cancelado incluído; ordem `created_at desc, id`; ingresso da API com o mesmo e-mail ausente; outra conta ausente).
- Pronto quando: `npm run gates` verde; a consulta tem `WHERE t.user_id = $user`; `checkInvariants` vazio.
- Commit: `feat(F05): consulta de Meus ingressos por participante`

## Etapa 2 — Vitrine, página do evento e compra
- Arquivos: `src/http/routes/storefront.ts` (`GET /`, `GET /eventos/:id`, `POST /eventos/:id/comprar`;
  `eventCardHtml`, `buyBlockHtml`; gateway simulado com `env.GATEWAY_DELAY_SCALE`), `src/http/app.ts`
  (`storefrontRoutes` com `{ db, env }`).
- Testes: `tests/unit/storefront-html.test.ts` (card e bloco de compra); `tests/integration/storefront.test.ts`
  (casos da spec, seção 7).
- Pronto quando: `npm run gates` verde; com `npm run up`, a vitrine lista um evento publicado por fixture, a página dele
  tem o formulário, um participante compra e cai em `/meus-ingressos` (ainda que a página só chegue na etapa 3, o
  `303` e o ingresso `pending` no banco já valem); evento lotado mostra `Ingressos esgotados` sem formulário.
- Commit: `feat(F05): vitrine, página do evento e compra pelo navegador`

## Etapa 3 — Página Meus ingressos
- Arquivos: `src/http/routes/my-tickets.ts` (`myTicketsRoutes`, `ticketRowsHtml`), `src/http/app.ts` (registro).
- Testes: casos de `ticketRowsHtml` em `tests/unit/storefront-html.test.ts`; parte HTTP de
  `tests/integration/my-tickets.test.ts` (rótulos exatos, códigos, isolamento entre dois participantes, visitante
  `302`, organizador `403`, sem `text-transform`).
- Pronto quando: `npm run gates` verde; compra com cartão final `0001` aparece `pendente` e, recarregando, `confirmado`
  em até 5 s; final `0002` vira `recusado`.
- Commit: `feat(F05): página Meus ingressos`

## Etapa 4 — Rajada de compras na vitrine
- Arquivos: `tests/concurrency/storefront-burst.test.ts` (20 rodadas, 30 POST simultâneos, lotação 5).
- Pronto quando: `npm run gates -- --only concurrency` verde três vezes seguidas (sempre 5 × `303` e 25 × `409` com
  `Ingressos esgotados`); `npm run gates` verde.
- Commit: `test(F05): rajada de compras na vitrine`

## Etapa 5 — Autochecagem do contrato
- `npm run up`; exercitar cada item de `contract.md` como o avaliador faria (com `env.sh`, `f5.js`, `lim`, esperas reais
  de 5 s, 10 s e 45 s, cadastro pela interface, página aberta antes da última vaga, rajada na vitrine); `GATE-F05-01`
  sozinho no fim; anotar resultado por item em `.runs/F05/impl-report.md`; `npm run down`.
- Commit: só se algo mudou (`fix(F05): …`, com teste de regressão).
