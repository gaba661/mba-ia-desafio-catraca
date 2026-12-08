# Arquitetura — Catraca

> Decisões técnicas, modelo de dados e regras que valem para todas as features. Estado compartilhado
> entre os agentes: leia antes de escrever spec, plano ou código. Requisitos e critérios ficam em
> `docs/prd.md`; em caso de conflito sobre texto exato (mensagens, rótulos, códigos de erro), vale o brief
> transcrito no PRD.

## 1. Stack

| Peça | Escolha | Versão fixada | Porquê |
|---|---|---|---|
| Runtime | Node.js | imagem `node:24-slim` | LTS madura, glibc. No host só rodam scripts `.mjs` sem dependência (qualquer LTS ≥ 22). |
| Linguagem | TypeScript | **5.9.3** | `npm i typescript` instala a 7.x, que o `typescript-eslint` 8.75 não aceita (`<6.1.0`). |
| HTTP | Fastify | 5.12.8 | `inject()` para testes; hooks simples para `X-Api-Key`. |
| Plugins | `@fastify/cookie` 11.1.5, `@fastify/formbody` 9.0.2 | | Cookie de sessão e formulários HTML. |
| UI | HTML renderizado no servidor, template tag `html` própria com escape automático | sem dependência | Toda página é dinâmica por construção; sem build de front, sem hidratação, sem JavaScript no cliente. |
| Banco | PostgreSQL | `postgres:18-alpine` | Volume em `/var/lib/postgresql` (o ponto de montagem mudou no 18). |
| Acesso a dados | `drizzle-orm` 0.45.4 + `pg` 8.23.1; `drizzle-kit` 0.31.11 (dev) | | UPDATE condicional coluna × coluna tipado; migration em SQL aplicada na subida. |
| Validação | `zod` 4.6.7 | | Corpo da API e formulários. |
| Senha | `node:crypto` `scrypt` | stdlib | Sem dependência nativa; custo baixo só em teste. |
| Testes | `vitest` 5.1.2 | | Roda no container de gates (Node 24). |
| Lint | `eslint` 10.16.0 + `typescript-eslint` 8.75.0 + `@eslint/js` 10.0.1 | | `--max-warnings=0`. |
| Dev | `tsx` 4.23.15, `@types/node` 24.x, `@types/pg` 8.23.1 | | |
| Navegador (avaliação) | `playwright-cli` | fora do `package.json` | Só o avaliador usa, para screenshot. O repositório não depende de browser. |

- Versões **exatas** no `package.json` (sem `^`) e `package-lock.json` commitado. `engines.node: ">=22"`.
- Um único app (Fastify) serve as páginas HTML e a API de parceiros: `$WEB = $API`.
- Descartado: **Next.js** (página sem `cookies()` é prerenderizada e congela a vitrine; build standalone e
  `proxy.ts` são fontes de erro; build lento). Design não é avaliado e "recarregar a página basta".

## 2. Estrutura do repositório

```
README.md  AGENTS.md  CLAUDE.md (só "@AGENTS.md")
package.json  package-lock.json  tsconfig.json  eslint.config.mjs  vitest.config.ts  drizzle.config.ts
Dockerfile  .dockerignore  docker-compose.yml  compose.gates.yaml  .env.example  .gitignore
.githooks/       pre-commit (relatório imutável), commit-msg (sem atribuição)
scripts/         Node .mjs só com stdlib: up down gates seed fixture check-artifacts
                 state evaluate cycle worktree flow, burst.sh, lib/
src/
  main.ts                     migra, roda a seed, sobe HTTP e o worker
  config/env.ts               único lugar com process.env
  db/                         schema.ts client.ts migrate.ts seed.ts migrations/
  domain/                     regras puras, sem I/O: messages money dates ids ticket-code
                              event-rules checkin gateway-outcome availability
  sales/                      F03: purchase cancel gateway-worker tickets
  events/                     F04: organizer-events dashboard
  http/                       app html layout session guards
    routes/                   health auth organizer storefront my-tickets checkin partner-api
  cli/                        fixture seed
tests/            unit/ integration/ concurrency/
docs/             prd.md arquitetura.md state.json
  Fxx-<slug>/     spec.md plan.md contract.md eval-report-<ts>.md eval-evidence-<ts>/
.claude/          settings.json, skills/ (spec-writer implement-feature evaluator fix-runner)
```

Pastas das features: `F01-fundacao`, `F02-contas`, `F03-vendas-api`, `F04-eventos-painel`, `F05-vitrine`,
`F06-checkin`.

Camadas (regra de lint `no-restricted-imports`): `domain` não importa `db`, `sales`, `events` nem `http`;
`http` não fala SQL, chama `sales`/`events`.

## 3. Modelo de dados (todas as tabelas nascem na F01)

```
users(id text pk 'usr_…', name, email unique (minúsculo), password_hash,
      role check in ('participant','organizer'), created_at)
sessions(id text pk = sha256(token), user_id fk, expires_at, created_at)
partner_keys(id text pk, name, key_hash unique = sha256(chave), created_at)
events(id text pk 'evt_…', organizer_id fk, name, starts_at timestamptz, venue,
       capacity int check (capacity >= 1), price_cents int check (price_cents > 0),
       status text check in ('draft','published','cancelled') default 'draft',
       occupied int not null default 0, check (occupied >= 0 and occupied <= capacity),
       published_at, cancelled_at, created_at, updated_at)
tickets(id text pk 'tkt_…', event_id fk, code text unique,
        status text check in ('pending','confirmed','declined','cancelled','refunded'),
        channel text check in ('web','partner'), user_id fk null, buyer_email text,
        price_cents int not null,          -- preço vigente no momento da compra (R03, R12)
        checked_in_at timestamptz null, created_at, updated_at)
        index (event_id, status); index (user_id)
gateway_requests(id bigserial pk, ticket_id fk unique, outcome check in ('approved','declined'),
        respond_at timestamptz, status check in ('scheduled','delivered') default 'scheduled',
        applied boolean null,              -- false = resposta tardia ignorada
        delivered_at, created_at)
        index (status, respond_at)
```

- "Publicado e não cancelado" é exatamente `status = 'published'` (um estado só, sem flag paralela).
- **I1:** evento não cancelado: `occupied = count(tickets pending + confirmed)`; cancelado: `occupied = 0`.
  **I2:** `0 <= occupied <= capacity` (CHECK). `checkInvariants()` em `sales/` roda no fim dos testes de
  integração e de concorrência.
- O número do cartão **nunca é persistido**: só decide `outcome` e `respond_at` na hora da compra.
- **Nenhuma migration nova depois da F01** sem ok do orquestrador (evita conflito nas waves paralelas).

## 4. Decisões duras

### 4.1 R07 — lotação sob concorrência

`purchaseTicket` (`src/sales/purchase.ts`), a mesma para vitrine e API, numa transação READ COMMITTED:

1. Valida a entrada (função pura: 16 dígitos, e-mail). Inválida: erro antes de tocar no banco.
2. `UPDATE events SET occupied = occupied + 1, updated_at = now() WHERE id = $1 AND status = 'published' AND occupied < capacity RETURNING price_cents`.
3. Zero linhas: `SELECT status FROM events WHERE id = $1`. Inexistente, `draft` ou `cancelled` →
   `event_not_available` (404); senão → `sold_out` (409). A ordem 404 antes de 409 sai daqui.
4. `INSERT INTO tickets (… status 'pending', price_cents = <RETURNING do passo 2>, code)`; colisão de
   `code` (23505) → novo código, até 5 tentativas.
5. `INSERT INTO gateway_requests (ticket_id, outcome, respond_at = now() + atraso)`.
6. Commit; `202` (API) ou redirecionamento para "Meus ingressos" (web). Não espera o gateway (R06).

Por que funciona: em READ COMMITTED, o UPDATE que encontra a linha travada espera e reavalia o `WHERE` na
versão nova; compras simultâneas viram fila na linha do evento e exatamente `capacity` passam. O CHECK é a
segunda barreira (overbooking vira erro, nunca dado errado).

**Ordem de travas:** toda operação que muda status de ingresso trava primeiro a linha do evento (compra: o
próprio UPDATE; worker e cancelamento: `SELECT … FOR UPDATE` no evento). Nunca "ler, conferir e gravar".

Provas: (a) `tests/concurrency/burst.test.ts`: app em porta efêmera, evento com lotação 5, 30 `fetch`
simultâneos na rota real, afirma 5×`202`, 25×`409`, `occupied = 5`; **20 rodadas** (`BURST_ROUNDS`), pool
`pg` com `max: 20`. (b) `tests/concurrency/mixed.test.ts`: compras aprovadas e recusadas (escala 0,01),
edição de lotação e cancelamento no meio; I1 e I2 valem, com amostragem de `occupied`. (c) teste unitário
do mapeamento final do cartão. (d) `scripts/burst.sh`: comando literal do passo 15 em N eventos novos.

### 4.2 Gateway assíncrono (R06, R08)

- Interface `PaymentGateway.requestCharge(tx, ticketId, cardNumber)`; implementação `SimulatedGateway` pelo
  final do cartão: `0001` aprovado rápido; `0002` recusado rápido; `0003` aprovado lento; `0004` recusado
  lento; qualquer outro, recusado rápido. Grava `gateway_requests` na transação da compra. Sem rede, sem chave.
- Atrasos padrão (uniforme): **rápido 2000–3500 ms**, **lento 31000–37000 ms** (dentro de "2 a 5 s" e
  "30 a 40 s", com folga para "confirmado em até 5 s", "pendente antes de 30 s" e "resolvido aos 45 s").
- `GATEWAY_DELAY_SCALE` (padrão `1`) multiplica os atrasos; só os testes automatizados mudam (nunca no
  `docker-compose.yml`).
- Worker (`src/sales/gateway-worker.ts`) no processo do app, laço a cada 250 ms (`WORKER_ENABLED`, padrão ligado):
  1. `SELECT … FROM gateway_requests WHERE status = 'scheduled' AND respond_at <= now() ORDER BY respond_at LIMIT 20 FOR UPDATE SKIP LOCKED`.
  2. Por pedido, em transação: trava o evento (`FOR UPDATE`); `UPDATE tickets SET status = <confirmed|declined> WHERE id = $1 AND status = 'pending'`.
  3. Mudou e é recusa: `UPDATE events SET occupied = occupied - 1 WHERE id = $2` (libera a vaga).
  4. `status = 'delivered'`, `applied = <mudou?>`, `delivered_at = now()`.
- Reinício: pedidos persistidos com `respond_at`; o worker entrega os vencidos ao voltar. Relógio único:
  `now()` do banco. `SKIP LOCKED` permite mais de um processo.

### 4.3 R11 — cancelamento e resposta tardia

`cancelEvent(eventId)` (`src/sales/cancel.ts`), uma transação:

1. `UPDATE events SET status = 'cancelled', cancelled_at = now(), occupied = 0 WHERE id = $1 AND status = 'published' RETURNING id` (zero linhas: nada acontece).
2. `UPDATE tickets SET status = CASE status WHEN 'confirmed' THEN 'refunded' ELSE 'cancelled' END WHERE event_id = $1 AND status IN ('confirmed','pending')`.

- Os ingressos mudam no instante do cancelamento (bem dentro dos 10 s), sem depender do worker.
- Resposta tardia: o worker exige `status = 'pending'`; nada muda, `applied = false`.
- Irreversível: nenhuma operação parte de `cancelled`; edição e publicação exigem
  `status IN ('draft','published')` no `WHERE`, inclusive por POST direto.
- Autorização (só o dono) fica na F04, que chama `cancelEvent` depois de conferir `organizer_id`.

### 4.4 R03 — lotação e preço

- Edição de lotação: `UPDATE events SET capacity = $new … WHERE id = $1 AND organizer_id = $2 AND status IN ('draft','published') AND occupied <= $new`. Zero linhas com evento existente →
  "Lotação não pode ficar menor que as vagas ocupadas".
- O ingresso guarda `price_cents` do `RETURNING` da compra. Receita = `SUM(price_cents) FILTER (WHERE status = 'confirmed')`, nunca `confirmados × preço atual`.
- Dinheiro em centavos inteiros. Entrada aceita `100`, `100,00`, `100.00`; saída `R$ 350,00` formatada à
  mão (**sem `Intl`**, que põe espaço não separável).

### 4.5 R09 — código do ingresso e IDs

- Código: 8 caracteres de `ABCDEFGHJKMNPQRSTUVWXYZ23456789` (sem `0/O/1/I/L`), `crypto.randomInt`,
  `UNIQUE`, nova tentativa em colisão. No check-in: `trim` + maiúsculas.
- IDs: `evt_`/`tkt_`/`usr_` + 12 caracteres aleatórios em base32.

### 4.6 Sessão, papéis e R13

- Login grava token aleatório (32 bytes) no cookie `catraca_session` (`HttpOnly`, `SameSite=Lax`, `Path=/`,
  sem `Secure`); o banco guarda só o sha256. Logout apaga linha e cookie. Validade de 7 dias.
- Cadastro cria sempre `participant` (nenhum campo de papel é lido do formulário). Organizador só pela seed.
- Guards (`http/guards.ts`): `requireUser`, `requireParticipant`, `requireOrganizer`.
  - Visitante em rota protegida → `302` para `/entrar?next=…`.
  - Participante em `/organizador/**` → `403` com "Acesso restrito a organizadores", sem dado de evento.
  - Organizador em evento de outro (GET **e** POST) → `404` "Evento não encontrado", idêntico ao de id
    inexistente. Toda consulta da área de organizador leva `AND organizer_id = $sessão`.
- Página de gestão sem token de formulário nem versão otimista (o passo 12 do fluxo cancela a partir de
  uma página aberta antes das compras). Proteção CSRF além de `SameSite=Lax` está fora de escopo.

### 4.7 API de parceiros — ordem de validação

Plugin Fastify com prefixo `/api/partner`:

1. Hook `onRequest` (antes do corpo): `X-Api-Key` ausente ou sem `sha256` em `partner_keys` →
   `401 {"error":"unauthorized"}`, para qualquer caminho sob o prefixo.
2. `setErrorHandler` do plugin converte qualquer erro de parsing ou tipo de conteúdo (JSON malformado,
   corpo vazio, 400/415 do Fastify) e falha do `zod` em `422 {"error":"invalid_request"}`.
3. `event_not_available` → `404`; `sold_out` → `409`.
4. Sucesso: `202 {"ticketId","code","status":"pending"}`.

`GET /events`: só `status = 'published'`, `availableSeats = capacity - occupied`, `priceCents`, `startsAt`
em ISO com offset `-03:00`. `GET /tickets/{id}`: qualquer canal; inexistente → `404 {"error":"ticket_not_found"}`.
`notFoundHandler` do plugin responde JSON. Sem rate limit (a rajada precisa passar).

### 4.8 Vitrine e "Ingressos esgotados"

- `/` lista eventos `published` com nome, data, local, preço e vagas disponíveis; sem vaga continua
  listado com `Ingressos esgotados`.
- `/eventos/:id`: com vaga, formulário de compra; sem vaga, `Ingressos esgotados` **no lugar** do
  formulário. POST que perde a corrida renderiza a mesma página com `Ingressos esgotados` (HTTP 409).
  Visitante que tenta comprar vai para `/entrar`. Cartão fora de 16 dígitos: "Cartão inválido", nenhum
  ingresso criado.
- `/meus-ingressos`: evento, status com o rótulo do brief em minúsculas exatas (`pendente`, `confirmado`,
  `recusado`, `cancelado`, `estornado`), código e valor pago. Sem `text-transform` no CSS.

### 4.9 Páginas sempre dinâmicas

Toda rota HTML consulta o banco a cada requisição e responde `Cache-Control: no-store`. Sem build de
páginas, cache em memória ou JavaScript no cliente: recarregar mostra o estado atual.

### 4.10 Textos exatos (R10, R12, R07)

`src/domain/messages.ts` concentra as strings, com teste unitário que compara os literais:
`Ingressos esgotados` · `Ingresso inválido para este evento` · `Evento cancelado` ·
`Ingresso não confirmado` · `Ingresso já utilizado` · `Entrada liberada` · painel: `Confirmados`,
`Pendentes`, `Check-ins`, `Vagas disponíveis`, `Receita`, `Estornados`.

Check-in (`domain/checkin.ts`, função pura na ordem de R10): (1) código inexistente ou de outro evento;
(2) evento cancelado; (3) não confirmado; (4) já utilizado; (5) liberado. Marcação atômica:
`UPDATE tickets SET checked_in_at = now() WHERE id = $1 AND status = 'confirmed' AND checked_in_at IS NULL`;
zero linhas → relê e decide de novo. Em evento cancelado o campo continua disponível e vale a lista.

### 4.11 Datas

`starts_at` em `timestamptz`. `datetime-local` interpretado como `America/Sao_Paulo` (`-03:00`, sem horário
de verão). Futuro (`starts_at > now()`) validado ao criar e ao editar, mesmo sem mudança no campo.
Exibição `dd/MM/aaaa HH:mm` com `Intl.DateTimeFormat` e `timeZone` explícito.

## 5. Harness (implementado pela F01)

| Comando | Script | O que faz |
|---|---|---|
| `npm run up` | `scripts/up.mjs` | Confere Docker; `docker compose up -d --build`; espera `/health` (até 180 s); em falha mostra `docker compose logs --tail 60` e sai ≠ 0; em sucesso imprime `$WEB`, `$API`, credenciais e chave. Idempotente. |
| `npm run down` | `scripts/down.mjs` | `docker compose down -v --remove-orphans` no projeto do produto e no de gates; confere que não sobrou container do projeto e que a porta não responde. |
| `npm run gates` | `scripts/gates.mjs` | `check-artifacts` no host; depois `docker compose -p <projeto>-gates -f compose.gates.yaml run --rm gates` (lint, typecheck, unit, integração, concorrência); derruba o projeto de gates sempre. `-- --only lint\|typecheck\|unit\|integration\|concurrency\|artifacts`. |
| `npm run seed` | `scripts/seed.mjs` | `docker compose exec app node dist/cli/seed.js` (idempotente). |
| `npm run fixture -- …` | `scripts/fixture.mjs` | `event --organizer <email> --capacity N --price-cents N --status draft\|published\|cancelled`, `cancel-event <id>`. Imprime JSON. |
| `npm run state` / `evaluate` / `cycle` | `scripts/*.mjs` | Já existem (etapa 0): estado, avaliação independente, ciclo implementar → avaliar → corrigir. |

- `docker-compose.yml` (sem `version:`, `name: catraca`): `db` (`postgres:18-alpine`, healthcheck
  `pg_isready`, volume `pgdata:/var/lib/postgresql`, **sem porta no host**) e `app` (build do `Dockerfile`,
  `depends_on: db: condition: service_healthy`, `ports: ["${CATRACA_PORT:-4300}:3000"]`, healthcheck com
  `fetch` em `/health`, `GATEWAY_DELAY_SCALE: ${GATEWAY_DELAY_SCALE:-1}`). Sem `container_name`.
- Migração e seed na subida do app (`src/main.ts`): `pg_advisory_lock`, migrations, seed, solta a trava,
  sobe HTTP e worker. Sem serviço one-shot, sem depender de `--wait`.
- `Dockerfile` multi-stage em `node:24-slim`: `deps` (`npm ci`), `dev` (alvo dos gates), `build` (`tsc`),
  `runtime` (`npm ci --omit=dev`, `dist/`, migrations, `USER node`, `CMD ["node","dist/main.js"]`).
- `compose.gates.yaml`: `db-test` (Postgres em `tmpfs`, sem porta) e `gates` (alvo `dev`, `DATABASE_URL`
  para `db-test`, `npm run gates:inner`). Código por `COPY`, sem bind mount.
- Gates internos, nesta ordem, parando no primeiro erro: `eslint . --max-warnings=0`, `tsc --noEmit`,
  `vitest run --project unit`, `--project integration` (Postgres real, `inject()`, gateway em escala 0,01,
  seed duas vezes), `--project concurrency` (rajada 30 × 20 rodadas e teste misto). Sem e2e de navegador.
- `check-artifacts`: PRD (features, 13 regras citadas, um CX por aresta), pasta de cada feature com spec,
  plano e contrato, mapa de cobertura completo, cada relatório com cabeçalho e um veredito por item, em
  **um único commit**, commit avaliado ancestral; `state.json` coerente; nenhuma atribuição em commit.
  `--final`: tudo `done`, último relatório aprovado, README com as cinco seções e os links dos PRs.
- Seed por `INSERT … ON CONFLICT (email) DO UPDATE SET name, role, password_hash` (chave: `ON CONFLICT
  (key_hash) DO NOTHING`). Roda a cada subida e por `npm run seed`. Credenciais no README. Rodar de novo
  não duplica e **restaura credenciais (senha), nome e papel** das três contas da seed (o `DO UPDATE`
  sobrescreve o que tiver sido alterado); a chave de parceiro é recriada se tiver sido apagada.

## 6. Portas, endereços e slots

- Padrão do repositório: web e API na **4300** do host. `$WEB = $API = http://localhost:4300`.
  Porta ocupada: `CATRACA_PORT=4310 npm run up`.
- Postgres nunca publica porta no host (nem no produto nem nos gates).
- `npm run up` descobre a porta efetiva (`docker compose port app 3000`) e a imprime; agentes usam o
  endereço impresso, nunca uma porta decorada.

### Ajuste local opcional (máquina de desenvolvimento, fora do git)

Para rodar várias cópias ao mesmo tempo (worktrees das waves paralelas, clone de validação), cada cópia
tem projeto compose, porta e sub-rede próprios. Os arquivos ficam fora do git (`.git/info/exclude`):
`.env`, `docker-compose.override.yml`, `compose.gates.override.yaml`, `.runs/`.

| Slot | Onde | `COMPOSE_PROJECT_NAME` | `CATRACA_PORT` | Sub-rede do produto | Sub-rede dos gates |
|---|---|---|---|---|---|
| 0 | repositório principal (`main`) | `catraca` | 27000 | `10.207.0.0/28` | `10.207.0.16/28` |
| 1 | worktree A da wave | `catraca-<fxx>` | 27010 | `10.207.0.32/28` | `10.207.0.48/28` |
| 2 | worktree B da wave | `catraca-<fxx>` | 27020 | `10.207.0.64/28` | `10.207.0.80/28` |
| 3 | reserva | `catraca-<fxx>` | 27030 | `10.207.0.96/28` | `10.207.0.112/28` |
| 7 | clone limpo da validação | `catraca-clone` | 27070 | `10.207.0.224/28` | `10.207.0.240/28` |

- `.env` na raiz da cópia com `COMPOSE_PROJECT_NAME` e `CATRACA_PORT` (vence o `name:` do compose).
- `docker-compose.override.yml` só com `networks: default: ipam: config: [{subnet: …}]` (lido automaticamente).
- `gates.mjs` usa `-p ${COMPOSE_PROJECT_NAME:-catraca}-gates` e acrescenta `-f compose.gates.override.yaml`
  se o arquivo existir.
- `npm run worktree -- add Fxx --slot N [--base-port 27000]` cria worktree, branch e `.env`; o override de
  sub-rede é escrito à parte (é específico da máquina).
- Sem nenhum desses arquivos, o repositório funciona com os padrões (porta 4300, rede padrão do Docker).
