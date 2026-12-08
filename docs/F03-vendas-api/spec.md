# Spec: F03 Motor de vendas e API de parceiros

- PRD: `docs/prd.md` (seção 1, brief: status, R05–R09, R11, gateway simulado, API de parceiros; seção 4, F03;
  seção 6, AC-F03-01 a AC-F03-10; seção 7, CX-02) · Arquitetura: `docs/arquitetura.md` (3, 4.1, 4.2, 4.3,
  4.5, 4.7)
- Provê: `purchaseTicket` (ocupação atômica, ingresso pendente com preço e código), gateway simulado e worker
  de respostas, `cancelEvent` (transições de R11), consulta de disponibilidade, as três rotas de
  `/api/partner`, o contador `occupied` e o ciclo de vida do ingresso.
- Consome: F01 (tabelas `events`, `tickets`, `gateway_requests`, `partner_keys`; chave da seed; fixtures de
  evento; ambiente).
- CX atribuído: CX-02 (F01→F03). Consumidores futuros: F04 (CX-04, CX-05, CX-06), F05 (CX-08), F06 (CX-10).
- Regras: R02, R03 (preço gravado no ingresso), R05, R06, R07, R08, R09, R11.

## 1. Visão técnica

A F03 é o núcleo transacional: uma única função de compra (`purchaseTicket`) usada pela API de parceiros
agora e pela vitrine na F05, um gateway simulado persistido em `gateway_requests` e entregue por um worker
no processo do app, a consulta de disponibilidade que F04 e F05 vão ler, e o plugin Fastify
`/api/partner` com o contrato fixo do brief. `cancelEvent` já existe desde a F01 com o comportamento final;
a F03 o cobre com testes junto do worker (resposta tardia ignorada). Nenhuma migration: tudo usa o schema
da F01.

## 2. Impacto na arquitetura

Escopo de arquivos combinado para a wave 2 (a F02 corre em paralelo): a F03 só cria ou altera arquivos em
`src/sales/**`, `src/http/routes/partner-api.ts`, a linha de registro do plugin em `src/http/app.ts` e
`tests/**`, mais três arquivos **novos** em `src/domain/` (regras puras previstas em
`docs/arquitetura.md` seção 2; nenhum arquivo existente de `domain/` muda).

- Arquivos novos:
  - `src/domain/gateway-outcome.ts` (domínio puro) — final do cartão → resultado e faixa de atraso; sorteio
    do atraso com escala.
  - `src/domain/purchase-input.ts` (domínio puro) — validação do corpo da compra (e-mail, cartão de 16
    dígitos); `isValidCardNumber` reaproveitável pela F05.
  - `src/domain/availability.ts` (domínio puro) — vagas disponíveis a partir de status, lotação e ocupadas.
  - `src/sales/purchase.ts` — `purchaseTicket` (R05, R06, R07, R09, R03).
  - `src/sales/gateway.ts` — interface `PaymentGateway` e `SimulatedGateway` (grava `gateway_requests` na
    transação da compra).
  - `src/sales/availability.ts` — `listOnSaleEvents`, `getEventAvailability` (consulta exportada para F04/F05).
  - `src/sales/tickets.ts` — `findTicket` (visão do ingresso para a API; qualquer canal).
  - `src/sales/partner-keys.ts` — `isValidPartnerKey` (sha256 + consulta em `partner_keys`).
  - `src/sales/invariants.ts` — `checkInvariants` (I1, I2), usada no fim dos testes de integração e
    concorrência.
  - `src/http/routes/partner-api.ts` — plugin com prefixo `/api/partner`.
  - Testes: `tests/unit/gateway-outcome.test.ts`, `tests/unit/purchase-input.test.ts`,
    `tests/unit/availability.test.ts`, `tests/integration/purchase.test.ts`,
    `tests/integration/gateway-worker.test.ts`, `tests/integration/partner-api.test.ts`,
    `tests/integration/cancel-worker.test.ts`, `tests/concurrency/burst.test.ts`,
    `tests/concurrency/mixed.test.ts`; helper `tests/helpers/sales.ts` (criar evento + rodar o worker até
    esvaziar).
- Arquivos alterados:
  - `src/sales/gateway-worker.ts` — preenche o ponto de extensão da F01 (mesma assinatura
    `startGatewayWorker(db)`; `src/main.ts` não muda).
  - `src/http/app.ts` — uma linha: `await app.register(partnerApiRoutes, { prefix: '/api/partner', db, env })`
    (e o import). Conflito esperado e trivial com a F02, que registra as rotas dela no mesmo arquivo.
- Não muda: `src/sales/cancel.ts` (já tem o comportamento de `docs/arquitetura.md` 4.3), `src/main.ts`,
  `src/config/env.ts`, `src/db/**`, `scripts/**`, `docker-compose.yml`, `README.md`, `AGENTS.md`.
- Dependências novas: nenhuma.

## 3. Decisões técnicas

| Decisão | Escolha | Por quê | Alternativa descartada |
|---|---|---|---|
| Função de compra | `purchaseTicket` única em `src/sales/purchase.ts`, para web e API, com o canal no argumento | R07 vale para os dois canais juntos (CX-08); uma só transação a provar | Uma função por canal (duas implementações da mesma corrida) |
| Erros da compra | Resultado discriminado `{ ok: false, error: 'invalid_request' \| 'event_not_available' \| 'sold_out' }`, sem exceção para caso de negócio | A rota mapeia direto para 422/404/409; a F05 mapeia para "Cartão inválido" e `Ingressos esgotados` sem `try/catch` | Classes de erro lançadas (fluxo de controle por exceção, fácil de vazar 500) |
| Lotação (R07) | `UPDATE events SET occupied = occupied + 1 … WHERE id = $1 AND status = 'published' AND occupied < capacity RETURNING price_cents`, READ COMMITTED (`docs/arquitetura.md` 4.1) | O UPDATE que espera a trava reavalia o `WHERE` na versão nova; exatamente `capacity` passam; o CHECK `occupied <= capacity` é a segunda barreira | `SELECT count(*)` + INSERT (corrida); `SERIALIZABLE` com nova tentativa (mais lento e mais código) |
| 404 antes de 409 | Zero linhas no UPDATE → `SELECT status FROM events WHERE id = $1`; ausente, `draft` ou `cancelled` → `event_not_available`; `published` → `sold_out` | A ordem do brief sai da própria consulta, sem ler antes de gravar | Ler o evento antes do UPDATE (duas leituras, janela de corrida na mensagem) |
| 422 antes de 404 | Validação pura da entrada antes de abrir transação | Brief: corpo inválido é verificado antes do evento; nenhum ingresso criado | Validar depois de achar o evento |
| Validação | Funções puras em `domain/purchase-input.ts` (sem zod): corpo precisa ser objeto; `buyerEmail` string que, após `trim`, casa `^[^\s@]+@[^\s@]+\.[^\s@]+$`; `cardNumber` string que casa `^[0-9]{16}$` (sem espaços, sem número JSON); campos extras ignorados | Regra exata e testável; o mesmo `isValidCardNumber` serve à F05 | `z.email()` (regras do zod mudam entre versões e aceitam/recusam casos difíceis de prever no contrato) |
| Preço no ingresso (R03) | `tickets.price_cents` = `price_cents` do `RETURNING` do UPDATE da compra | Preço da mesma versão da linha que concedeu a vaga; Receita da F04 soma isso | Ler o preço em outra consulta (pode pegar preço já mudado) |
| Código (R09) | `newTicketCode()` da F01; INSERT do ingresso dentro de `tx.transaction(...)` (SAVEPOINT); `23505` em `tickets_code_unique` → novo código, até 5 tentativas; esgotou → erro 500 | Violação de unicidade aborta a transação no Postgres; o SAVEPOINT permite tentar de novo sem perder a vaga já reservada | Confiar só na raridade (31^8) sem nova tentativa |
| IDs | `newId('tkt')` (`tkt_` + 12 base32) | Formato da F01; brief deixa o formato livre | UUID |
| Cartão | Nunca persistido: só decide `outcome` e `respond_at` dentro de `SimulatedGateway.requestCharge` | `docs/arquitetura.md` 3 e PRD seção 8 | Guardar os 4 últimos dígitos (desnecessário) |
| Gateway (R06, R08) | `PaymentGateway.requestCharge(tx, ticketId, cardNumber)`; `SimulatedGateway` grava `gateway_requests(outcome, respond_at = now() + atraso)` na transação da compra | Compra responde sem esperar (R06); pedido sobrevive a reinício; relógio único do banco | `setTimeout` em memória (perde respostas no reinício; não escala a mais de um processo) |
| Mapeamento do cartão | Final `0001` aprovado rápido; `0002` recusado rápido; `0003` aprovado lento; `0004` recusado lento; qualquer outro final recusado rápido | Tabela do brief | — |
| Atrasos | Uniformes: rápido 2000–3500 ms, lento 31000–37000 ms, multiplicados por `GATEWAY_DELAY_SCALE` (padrão 1; gates usam 0,01) | Dentro de "2 a 5 s" e "30 a 40 s" com folga para "confirmado em até 5 s", "pendente aos 29 s" e "resolvido aos 45 s" | Faixas inteiras do brief (2–5 s estouraria os 5 s com o intervalo do worker) |
| Worker | No processo do app, laço com `setTimeout` encadeado a cada 250 ms (`WORKER_ENABLED`); cada passo: até 20 transações curtas, cada uma reivindica **um** pedido vencido com `FOR UPDATE SKIP LOCKED`, trava o evento, faz a transição condicional e marca entregue; para cedo quando não há pedido vencido | Transação curta segura a trava do evento pelo mínimo (não atrasa compras da rajada); `SKIP LOCKED` permite mais de um processo; encadeado não sobrepõe passos | Um `SELECT … LIMIT 20` e todas as entregas numa transação só (trava eventos por mais tempo); serviço separado no compose (mais um container) |
| Ordem de travas | Compra: o próprio UPDATE do evento. Worker: pedido (`SKIP LOCKED`) → evento (`SELECT … FOR UPDATE`) → ingresso. Cancelamento: UPDATE do evento → ingressos | Ordem total por evento entre quem muda status de ingresso; o pedido travado pelo worker é linha que nenhuma outra operação trava (sem ciclo) | Travar o ingresso antes do evento (abre deadlock com o cancelamento) |
| Resposta tardia (R11) | `UPDATE tickets SET status = $novo WHERE id = $1 AND status = 'pending'`; zero linhas → `applied = false`, nada muda (nem `occupied`) | Ingresso `cancelled`/`refunded` não volta; a vaga não é devolvida duas vezes | Checar o status em memória antes de gravar |
| Recusa libera vaga (R08) | Só quando a transição mudou a linha e o resultado é recusa: `UPDATE events SET occupied = occupied - 1 WHERE id = $2 AND status = 'published'` | Mantém I1 (ocupadas = pendentes + confirmados) | Recalcular `occupied` com `count(*)` (custo e corrida) |
| Reinício | Pedidos persistidos; o worker entrega os vencidos ao voltar (atrasados, mas corretos); `stop()` espera o passo em andamento | `docs/arquitetura.md` 4.2 | Recriar agendamentos em memória na subida |
| Autenticação da API | Hook `onRequest` do plugin: `X-Api-Key` ausente, vazio ou sem `sha256` em `partner_keys` → `401 {"error":"unauthorized"}`, antes de ler o corpo; uma consulta por requisição, sem cache | 401 vence tudo (inclusive corpo inválido e caminho inexistente sob o prefixo); chave recriada pela seed vale na hora | Cache em memória da chave (fica velho se a seed recriar) |
| Corpo inválido | `setErrorHandler` do plugin: erro de parsing (JSON malformado, corpo vazio com `application/json`, `415` de tipo de conteúdo) → `422 {"error":"invalid_request"}`; erro sem `statusCode` < 500 → log + `500 {"error":"internal"}` | O Fastify devolveria 400/415 com o próprio formato | Deixar o 400 padrão do Fastify |
| Caminho desconhecido | `setNotFoundHandler` do plugin (depois do hook de chave): `404 {"error":"not_found"}` JSON | Prefixo inteiro fala JSON; sem chave continua 401 | Página HTML 404 da aplicação |
| Listagem | Só `status = 'published'`, ordenada por `starts_at, id`; cada item com exatamente `id`, `name`, `startsAt` (ISO com `-03:00`, `toIsoOffset` da F01), `priceCents`, `availableSeats = capacity - occupied` | Formato do brief; contador mantido por I1 dispensa `count(*)` | `count(*)` de ingressos por evento a cada chamada |
| Consulta de ingresso | `GET /tickets/:id`: `{ ticketId, code, eventId, status, checkedIn }` com `checkedIn = checked_in_at IS NOT NULL`, qualquer canal, qualquer status de evento; ausente → `404 {"error":"ticket_not_found"}` | Brief; F06 só grava `checked_in_at` | Filtrar por canal `partner` |
| Prova de R07 | `tests/concurrency/burst.test.ts`: app em porta efêmera, 30 `fetch` simultâneos na rota real, **20 rodadas como 20 testes** (`test.each`), constante no arquivo; `tests/concurrency/mixed.test.ts` com invariantes | Teste que passa uma vez não prova; cada rodada aparece na contagem dos gates | `BURST_ROUNDS` por variável de ambiente (exigiria mexer em `src/config/env.ts`, fora do escopo da wave; `process.env` é proibido em `tests/`) |
| `scripts/burst.sh` | Fica para a validação final (orquestrador); o contrato da F03 roda o comando literal do passo 15 direto | Escopo da wave 2 não inclui `scripts/` | Criar o script nesta feature |

## 4. Componentes

### Domínio (puro)
- `cardOutcome(cardNumber: string): { outcome: 'approved' | 'declined'; speed: 'fast' | 'slow' }` — pelos 4
  últimos dígitos: `0001` approved/fast, `0002` declined/fast, `0003` approved/slow, `0004` declined/slow,
  outro declined/fast.
- `GATEWAY_DELAY_MS = { fast: [2000, 3500], slow: [31000, 37000] }`;
  `gatewayDelayMs(speed, scale, rand = Math.random): number` — `round((min + rand() * (max - min)) * scale)`.
- `parsePurchaseBody(body: unknown): { ok: true; buyerEmail: string; cardNumber: string } | { ok: false }` —
  regras da seção 3; `buyerEmail` devolvido com `trim`.
- `isValidCardNumber(value: unknown): value is string` — `^[0-9]{16}$`.
- `availableSeats(e: { status: EventStatus; capacity: number; occupied: number }): number` — `cancelled` → 0;
  senão `max(0, capacity - occupied)`.

### Serviços (`src/sales/`)
- `type PurchaseInput = { eventId: string; cardNumber: string; buyer: { channel: 'partner'; email: string } | { channel: 'web'; userId: string } }`.
- `purchaseTicket(deps: { db: Db; gateway: PaymentGateway; newCode?: () => string }, input: PurchaseInput): Promise<PurchaseResult>`
  — `PurchaseResult = { ok: true; ticket: { id; code; eventId; status: 'pending'; priceCents } } | { ok: false; error: 'invalid_request' | 'event_not_available' | 'sold_out' }`.
  Passos de `docs/arquitetura.md` 4.1 numa transação: valida (canal `partner`: e-mail e cartão; canal `web`:
  cartão) → UPDATE condicional → (zero linhas: SELECT status → 404/409, sem gravar nada) → INSERT do ingresso
  (`pending`, `channel`, `user_id` ou `buyer_email`, `price_cents` do RETURNING, código com nova tentativa)
  → `gateway.requestCharge(tx, ticketId, cardNumber)` → commit. `newCode` só para teste de colisão.
  Chamadores: rota da API (F03), rota de compra da vitrine (F05).
- `interface PaymentGateway { requestCharge(tx: Tx, ticketId: string, cardNumber: string): Promise<void> }`;
  `createSimulatedGateway({ scale, rand? }): PaymentGateway` — INSERT em `gateway_requests` com
  `respond_at = now() + make_interval(secs => <atraso ms>/1000.0)`.
- `processDueGatewayRequests(db: Db, limit = 20): Promise<number>` — entrega até `limit` pedidos vencidos
  (seção 6); devolve quantos entregou. Usada pelo laço e pelos testes (determinística).
- `startGatewayWorker(db: Db, opts?: { intervalMs?: number; onError?: (e: unknown) => void }): GatewayWorker`
  — laço encadeado (padrão 250 ms); erro num passo vai para `onError` (padrão: `process.stderr`) e o laço
  continua; `stop()` cancela o próximo passo e espera o atual.
- `listOnSaleEvents(db: Db): Promise<OnSaleEvent[]>` — `{ id, name, venue, startsAt: Date, priceCents, capacity, occupied, availableSeats }`
  de `status = 'published'`, por `starts_at, id`. Consumida pela rota da API e pela vitrine (F05).
- `getEventAvailability(db: Db, eventId: string): Promise<{ status; capacity; occupied; availableSeats } | null>`
  — qualquer status (`cancelled` → `availableSeats` 0). Consumida por F04 (painel) e F05 (página do evento).
- `findTicket(db: Db, ticketId: string): Promise<{ ticketId; code; eventId; status; checkedIn } | null>`.
- `isValidPartnerKey(db: Db, key: string | undefined): Promise<boolean>` — vazio/ausente → `false` sem consulta.
- `checkInvariants(db: Db): Promise<string[]>` — lista de violações de I1/I2 (vazia = ok).
- `cancelEvent(db, eventId)` — já existe (F01); sem mudança.

### HTTP
- `partnerApiRoutes(app, opts: { db: Db; env: Env })` — plugin registrado com `prefix: '/api/partner'`;
  cria `createSimulatedGateway({ scale: env.GATEWAY_DELAY_SCALE })` uma vez; hook, handlers de erro e de 404
  encapsulados no plugin (não afetam as páginas HTML).

## 5. Contratos de borda

Toda resposta do prefixo é JSON (`Content-Type: application/json; charset=utf-8`), corpo serializado pelo
Fastify sem espaços. `$KEY` = chave da seed (`pk_catraca_demo_7f3a9c2e51d84b06`).

| Método e caminho | Caso | Status | Corpo |
|---|---|---|---|
| qualquer, sob `/api/partner` | `X-Api-Key` ausente, vazio ou inválido (vence todos os outros casos) | `401` | `{"error":"unauthorized"}` |
| `GET /api/partner/events` | chave válida | `200` | `[{"id":"evt_…","name":"…","startsAt":"2027-03-05T21:00:00-03:00","priceCents":10000,"availableSeats":2}, …]` (só publicados; `[]` se nenhum) |
| `POST /api/partner/events/:eventId/purchases` | corpo inválido: não-objeto, campo faltando, `buyerEmail` mal formado, `cardNumber` que não é string de 16 dígitos, JSON malformado, corpo vazio, tipo de conteúdo não JSON | `422` | `{"error":"invalid_request"}` |
| | evento inexistente, `draft` ou `cancelled` | `404` | `{"error":"event_not_available"}` |
| | publicado sem vaga | `409` | `{"error":"sold_out"}` |
| | sucesso | `202` | `{"ticketId":"tkt_…","code":"K7Q2M9XA","status":"pending"}` |
| `GET /api/partner/tickets/:ticketId` | existe (qualquer canal) | `200` | `{"ticketId":"tkt_…","code":"…","eventId":"evt_…","status":"confirmed","checkedIn":false}` |
| | não existe | `404` | `{"error":"ticket_not_found"}` |
| outro caminho sob o prefixo | chave válida | `404` | `{"error":"not_found"}` |

- Nenhum caso de erro cria ingresso nem altera `occupied`.
- Comandos de fixture usados (F01, sem mudança): `npm run -s fixture -- event …` e `cancel-event <id>`.

## 6. Dados

Tabelas da F01, sem coluna nova: `events` (`status`, `capacity`, `price_cents`, `occupied`, `starts_at`),
`tickets` (todas), `gateway_requests` (todas), `partner_keys` (`key_hash`).

Consultas críticas:

```sql
-- compra, passo 2 (concede a vaga e devolve o preço vigente)
UPDATE events SET occupied = occupied + 1, updated_at = now()
 WHERE id = $1 AND status = 'published' AND occupied < capacity
RETURNING price_cents;
-- compra, passo 3 (só com zero linhas acima)
SELECT status FROM events WHERE id = $1;
-- gateway simulado, na transação da compra
INSERT INTO gateway_requests (ticket_id, outcome, respond_at)
VALUES ($1, $2, now() + make_interval(secs => $3 / 1000.0));

-- worker, uma transação por pedido
SELECT g.id, g.ticket_id, g.outcome, t.event_id
  FROM gateway_requests g JOIN tickets t ON t.id = g.ticket_id
 WHERE g.status = 'scheduled' AND g.respond_at <= now()
 ORDER BY g.respond_at LIMIT 1
   FOR UPDATE OF g SKIP LOCKED;
SELECT id FROM events WHERE id = $event FOR UPDATE;
UPDATE tickets SET status = $novo, updated_at = now()
 WHERE id = $ticket AND status = 'pending';            -- condicional: resposta tardia não muda nada
UPDATE events SET occupied = occupied - 1, updated_at = now()
 WHERE id = $event AND status = 'published';           -- só se mudou e $novo = 'declined'
UPDATE gateway_requests SET status = 'delivered', applied = $mudou, delivered_at = now() WHERE id = $g;

-- listagem
SELECT id, name, starts_at, price_cents, capacity - occupied AS available_seats
  FROM events WHERE status = 'published' ORDER BY starts_at, id;
-- chave
SELECT 1 FROM partner_keys WHERE key_hash = $sha256;
```

Invariantes que a F03 mantém (verificadas por `checkInvariants`):
- **I1:** evento não cancelado: `occupied = count(tickets pending + confirmed)`; cancelado: `occupied = 0` e
  nenhum ingresso `pending`/`confirmed`.
- **I2:** `0 <= occupied <= capacity` (também CHECK do schema).
- **I3:** todo ingresso tem exatamente um `gateway_requests`; `applied` é `null` enquanto `scheduled`.
- Ciclo de vida: `pending → confirmed | declined` (worker), `pending → cancelled` e `confirmed → refunded`
  (cancelamento). Nenhuma transição parte de `declined`, `cancelled` ou `refunded`.

## 7. Testes

- **Unitários** (`tests/unit/`):
  - `gateway-outcome.test.ts`: os quatro finais e dois "outros" (`0000`, `9999`, `0005`); limites do atraso
    com `rand` 0 e 0,999…; escala 0,01; atraso sempre inteiro dentro da faixa × escala.
  - `purchase-input.test.ts`: válido; `buyerEmail` ausente, vazio, `ana`, `ana@x`, com espaço no meio;
    `cardNumber` ausente, `123`, 15 e 17 dígitos, com letra, com espaço, número JSON; corpo `null`, array,
    string; campos extras ignorados; `isValidCardNumber`.
  - `availability.test.ts`: publicado, rascunho e cancelado (0); `occupied = capacity` → 0.
- **Integração** (Postgres real, `inject()`, escala 0,01; `checkInvariants` vazio no `afterAll` de cada
  arquivo):
  - `purchase.test.ts`: sucesso grava `pending`, canal, `buyer_email`/`user_id`, `price_cents` do evento,
    `gateway_requests` agendado, `occupied + 1`; preço alterado depois vale só para a compra seguinte;
    `invalid_request` não toca no banco; `event_not_available` para inexistente, rascunho e cancelado;
    `sold_out` com lotação cheia; 404 vence 409 (cheio e cancelado); colisão de código (gerador injetado
    repetindo) gera outro e a compra passa; 5 colisões seguidas → erro sem ingresso e sem vaga presa;
    nenhuma coluna guarda o cartão.
  - `gateway-worker.test.ts`: `processDueGatewayRequests` confirma `0001`, recusa `0002`/outro e devolve a
    vaga; pedido ainda não vencido não é entregue; `applied = true`; pedidos vencidos enquanto o worker
    estava parado são entregues no próximo passo (reinício); `startGatewayWorker` + `stop()` entrega e para.
  - `cancel-worker.test.ts`: confirmado → `refunded`, pendente → `cancelled`, `occupied = 0`; resposta que
    vence depois (aprovação e recusa) não muda status, `applied = false`, `occupied` continua 0; segunda
    chamada de `cancelEvent` devolve `false`.
  - `partner-api.test.ts`: 401 nas três rotas sem chave, com chave errada e vazia, e em caminho inexistente;
    401 vence corpo inválido; listagem com formato exato, filtro de status, `startsAt` com `-03:00`;
    compra 202 com formato exato; 422 para cada corpo inválido (inclusive JSON malformado, corpo vazio,
    `text/plain`); 422 vence 404; 404 nos três casos; 409; 404 vence 409; consulta 200 com formato exato,
    `checkedIn` verdadeiro depois de `checked_in_at` gravado, ingresso de canal `web` inserido por SQL; 404
    `ticket_not_found`; 404 JSON em caminho desconhecido com chave.
- **Concorrência** (`tests/concurrency/`, pool `max: 20`):
  - `burst.test.ts`: `buildApp` + `listen({ port: 0, host: '127.0.0.1' })`, `WORKER` desligado; por rodada,
    evento novo com lotação 5 e 30 `fetch` simultâneos com cartões `…0001` e e-mails distintos; afirma
    exatamente 5×`202` e 25×`409` (corpo `{"error":"sold_out"}`), `occupied = 5`, 5 ingressos `pending`,
    5 códigos distintos; **20 rodadas, uma por teste** (`test.each`), mais `checkInvariants` vazio no fim.
    **Requisito da implementação** (verificado pelo `GATE-CONC-01`): o arquivo tem 20 testes, um por rodada, de
    modo que a linha dele no resumo do vitest 5.1.2 mostre `(N tests)` com N ≥ 20; a suíte de concorrência
    soma ao menos 21 testes.
  - `mixed.test.ts`: worker ligado (intervalo 20 ms, escala 0,01); por evento (5 eventos, lotação 5):
    40 compras concorrentes com cartões mistos (`0001`, `0002`, `0003`, `0004`, `9999`), aumentos e reduções
    de lotação com o UPDATE condicional de `docs/arquitetura.md` 4.4 executado por SQL, e `cancelEvent` em
    um ponto aleatório para metade dos eventos; amostragem de `occupied <= capacity` a cada 5 ms durante a
    carga; ao final (todos os pedidos entregues), I1, I2 e I3 valem, nenhum ingresso de evento cancelado
    está `pending`/`confirmed` e nenhum evento passou da lotação.
  - `schema-occupied.test.ts` (F01) continua.
- **Regressão das features consumidas:** testes da F01 verdes (`cancel.test.ts`, `fixture.test.ts`,
  `migrate-seed.test.ts`, `http.test.ts`); o fixture `cancel-event` continua com a mesma saída.
