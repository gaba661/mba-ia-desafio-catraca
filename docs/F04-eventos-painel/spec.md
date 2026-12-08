# Spec: F04 Eventos do organizador e painel

- PRD: `docs/prd.md` (seção 1, brief: R01–R05, R11–R13; seção 4, F04; seção 6, AC-F04-01 a AC-F04-10; seção 7,
  CX-03 a CX-06) · Arquitetura: `docs/arquitetura.md` (2, 3, 4.3, 4.4, 4.6, 4.9, 4.10, 4.11)
- Provê: lista dos próprios eventos (`/organizador`), criação em rascunho, página de gestão com URL própria
  (`/organizador/eventos/:id`) com edição, publicação, cancelamento e painel; isolamento por dono; ponto de
  extensão na página de gestão para o check-in.
- Consome: F02 (sessão e guard de organizador); F03 (`occupied` para a regra de lotação, ingressos para o painel,
  `cancelEvent`, listagem da API como canal de venda do que foi publicado).
- CX atribuídos: CX-03 (F02→F04), CX-04, CX-05, CX-06 (F03→F04). Consumidores: F05 (CX-09) e F06 (CX-11).
- Regras: R01, R02, R03, R04, R05, R11, R12, R13.

## 1. Visão técnica

A F04 preenche a área de organizador que a F02 deixou protegida e vazia. Toda a regra mora em `src/events/`
(serviço com SQL, sempre com `organizer_id` da sessão) e `src/domain/event-rules.ts` (validação pura do
formulário); as rotas ficam no plugin `organizerRoutes` (herdam `requireOrganizer`). A edição de lotação é um
`UPDATE` condicional em `events` (`occupied <= nova lotação`), o cancelamento delega para `cancelEvent` da F03
depois de conferir o dono e o painel é uma consulta agregada sobre `tickets` (preço gravado em cada ingresso).
A página de gestão já nasce com o ponto de extensão do check-in em arquivo próprio, para a F06 não editar
`organizer.ts`. Nenhuma migration.

## 2. Impacto na arquitetura

- Arquivos novos:
  - `src/domain/event-rules.ts` (domínio puro) — `validateEventForm`, `parseCapacity`, textos de erro do
    formulário (`EVENT_FORM_TEXT`), rótulos de status do evento (`EVENT_STATUS_LABEL`).
  - `src/events/organizer-events.ts` (serviço) — consultas e comandos da área de organizador, todos com
    `organizerId`: `listOwnEvents`, `findOwnEvent`, `createDraftEvent`, `updateOwnEvent`, `publishOwnEvent`,
    `cancelOwnEvent`.
  - `src/events/dashboard.ts` (serviço) — `getDashboard` (os seis números de R12).
  - `src/events/public-events.ts` (serviço, para a F05) — `findPublishedEvent` (sem dono; só `published`).
  - `src/http/routes/checkin-section.ts` — ponto de extensão da F06: `renderCheckinSection(event, state?)`
    (devolve `html```, vazio) e `checkinRoutes` (plugin vazio registrado dentro de `organizerRoutes`).
  - Testes: `tests/unit/event-rules.test.ts`, `tests/integration/organizer-events.test.ts`,
    `tests/integration/dashboard.test.ts`, `tests/concurrency/capacity-edit.test.ts`.
- Arquivos alterados:
  - `src/http/routes/organizer.ts` — lista, criação, página de gestão, edição, publicação, cancelamento; exporta
    `sendManagementPage` (reusada pela F06).
  - `src/http/layout.ts` — só CSS (classes `painel`, `status`); navegação não muda.
- Não muda: `src/sales/**` (consumido como está), `src/http/app.ts` (o plugin já está registrado),
  `src/http/guards.ts`, `src/domain/messages.ts` (já tem `DASHBOARD`, `TEXT.eventNotFound`,
  `TEXT.capacityBelowOccupied`), `src/db/**`, `scripts/**`, `README.md`, `AGENTS.md`.
- Dependências novas: nenhuma.

## 3. Decisões técnicas

| Decisão | Escolha | Por quê | Alternativa descartada |
|---|---|---|---|
| Onde ficam as regras | Validação pura em `domain/event-rules.ts`; SQL em `events/`; rotas só montam HTML | Camadas de `docs/arquitetura.md` 2 e lint (`http/routes` não importa `drizzle-orm` nem `db/schema`) | SQL nas rotas (lint barra) |
| Dono em toda consulta | Toda função de `events/organizer-events.ts` e `events/dashboard.ts` recebe `organizerId` e põe `AND organizer_id = $org` no `WHERE` | R13: não existe consulta "por id" sem dono na área; evento de outro e inexistente caem no mesmo `null` | Buscar por id e comparar o dono no código (fácil de esquecer num POST) |
| Resposta para evento de outro | `404` com a página `Evento não encontrado` (`TEXT.eventNotFound`), sem id, nome nem número, idêntica à do id inexistente, em GET e em todo POST | `docs/arquitetura.md` 4.6; não revela existência | `403` (revela que o evento existe) |
| Ordem nos POST | dono (404) → evento cancelado (409) → validação do formulário (422) → `UPDATE` condicional (409) | Corpo inválido em evento de outro não pode responder 422 (vazaria existência) | Validar o corpo antes do dono |
| Rotas | `GET /organizador`, `GET`/`POST /organizador/eventos/novo`, `GET /organizador/eventos/:id`, `POST /organizador/eventos/:id/editar`, `/publicar`, `/cancelar` | Caminho da gestão fixado pelo PRD; ações com caminho próprio (sem campo "ação" no corpo) | `PUT`/`DELETE` (formulário HTML só faz GET/POST) |
| Sucesso de POST | `303` para `GET /organizador/eventos/:id` | Recarregar não reenvia o POST; a página mostra o estado do banco | Renderizar direto no POST |
| Erro de POST | Mesma página com mensagens e os valores digitados, exatamente como vieram no corpo (sem `trim` nem conversão; ex.: `1.5`, `   `, `amanhã`): `422` (validação), `409` (lotação abaixo das ocupadas, evento cancelado, publicar cancelado, cancelar rascunho) | Feedback sem estado no servidor (sem flash) | Redirecionar com `?erro=` |
| Relógio do "futuro" | `select now()` do banco passado para `validateEventForm(input, now)`; vale ao criar e ao editar, mesmo sem mudar a data | Relógio único da arquitetura (`now()` do banco); R01 "ao criar e ao editar" | `new Date()` do processo |
| Data do formulário | `datetime-local` (`AAAA-MM-DDTHH:MM`) interpretado em `-03:00` (`parseLocalDateTime` da F01); o formulário de edição mostra `toDatetimeLocal(starts_at)` | `docs/arquitetura.md` 4.11 | Texto livre `dd/MM/aaaa` |
| Preço | Campo `price` em reais, `parseReais` da F01 (`100`, `100,00`, `100.00`, até 2 decimais, > 0); o campo de edição vem preenchido sem `R$`, ex.: `150,00` | `docs/arquitetura.md` 4.4 | Campo em centavos |
| Lotação | `^\d+$`, 1 ≤ n ≤ 1.000.000 | R01 (inteiro ≥ 1); teto evita estouro do `int` do Postgres virar `500` | Sem teto |
| Edição de lotação (R03) | Um único `UPDATE … SET name, venue, starts_at, capacity, price_cents WHERE id AND organizer_id AND status IN ('draft','published') AND occupied <= $capacity`; zero linhas → relê `status`, `occupied` (com dono) | Atômico contra compras simultâneas (a compra é `UPDATE … occupied < capacity` na mesma linha); a edição inteira é rejeitada junto | Ler `occupied`, comparar e gravar (corrida) |
| Preço novo (R03) | Só muda `events.price_cents`; o ingresso já guarda o preço do `RETURNING` da compra (F03) | Receita soma o preço de cada ingresso | Recalcular Receita com o preço atual |
| Publicar | `UPDATE … SET status='published', published_at=now() WHERE id AND organizer_id AND status='draft'`; já publicado = sem efeito (303); cancelado = 409 | R02, R11 (não republica) | Exigir data futura para publicar (fora de escopo: "regras para evento cuja data já passou") |
| Cancelar | `findOwnEvent` (dono) e então `cancelEvent(db, id)` da F03; rascunho → 409 sem efeito; já cancelado → sem efeito (303) | `docs/arquitetura.md` 4.3: autorização na F04; transições de R11 numa transação só | Reimplementar o cancelamento |
| Página aberta antes das compras | Formulários sem token nem versão; publicar e cancelar aceitam corpo vazio | Passo 12 do fluxo cancela a partir de página aberta antes das compras | Token de formulário / versão otimista |
| Evento cancelado na página | Sem formulário de edição, publicação e cancelamento; parágrafo "Este evento foi cancelado e não pode mais ser editado nem publicado."; painel e seção de check-in continuam | AC-F04-09; R10 deixa o campo de check-in disponível | Esconder o painel |
| Literais reservados | A área de organizador nunca escreve `Evento cancelado` (com E maiúsculo) nem `Ingressos esgotados`; status do evento aparece como `rascunho`, `publicado`, `cancelado` | `Evento cancelado` é mensagem de check-in da F06 (R10); evita falso positivo nos contratos | Rótulo "Evento cancelado" no cabeçalho |
| Painel | `getDashboard` com uma consulta agregada (`count(*) filter`, `sum(price_cents) filter`); Vagas disponíveis por `availableSeats` (domínio da F03) sobre `capacity`/`occupied`/`status` | Mesma fonte da API (`availableSeats`); I1 garante `occupied = pendentes + confirmados` | Contar com várias consultas |
| Markup do painel | `<section class="painel"><h2>Painel</h2><dl>` com `<dt>Rótulo</dt><dd>valor</dd>`; cada rótulo de `DASHBOARD` aparece **uma vez** na página inteira, como texto completo do `<dt>` | Contratos leem o texto que vem logo depois do rótulo | Tabela com rótulos repetidos |
| Receita | `formatCents` da F01: `R$ 350,00` com espaço comum (U+0020), sem `Intl` | Texto do fluxo do avaliador | `Intl.NumberFormat` (espaço não separável) |
| Ponto de extensão do check-in | `sendManagementPage` chama `renderCheckinSection(event, state)` de `checkin-section.ts` (hoje `html```); `organizerRoutes` registra `checkinRoutes` (plugin vazio) **depois** do `addHook(requireOrganizer)` | A F06 escreve só no arquivo dela; o guard e o 404 de dono valem para as rotas dela | F06 editar `organizer.ts` (conflito na wave 4) |
| Campos forjados | Criação lê só `name`, `startsAt`, `venue`, `capacity`, `price`; dono vem da sessão, status nasce `draft` | R02, R13 | Ler `status`/`organizerId` do corpo |

## 4. Componentes

### `src/domain/event-rules.ts`
- `type EventFormInput = { name?: unknown; startsAt?: unknown; venue?: unknown; capacity?: unknown; price?: unknown }`
- `type EventFormValue = { name: string; venue: string; startsAt: Date; capacity: number; priceCents: number }`
- `validateEventForm(input, now: Date): { ok: true; value: EventFormValue } | { ok: false; errors: string[] }`
  — `trim` em tudo; nome e local 1–200 caracteres; `parseLocalDateTime` + `startsAt > now`; `parseCapacity`;
  `parseReais`. Junta todos os erros (um por campo). Não muda.
- `parseCapacity(s): number | null` — `^\d+$`, 1 a 1.000.000.
- `EVENT_FORM_TEXT` — `nameRequired: 'Informe o nome do evento'`, `venueRequired: 'Informe o local'`,
  `startsAtInvalid: 'Informe data e hora válidas'`, `startsAtPast: 'A data de início precisa estar no futuro'`,
  `capacityInvalid: 'Lotação deve ser um número inteiro maior ou igual a 1'`,
  `priceInvalid: 'Preço deve ser um valor em reais maior que zero'`,
  `cancelledNoEdit: 'Este evento foi cancelado e não pode mais ser editado nem publicado.'`,
  `draftNoCancel: 'Só evento publicado pode ser cancelado'`. Lotação abaixo das ocupadas usa
  `TEXT.capacityBelowOccupied`.
- `EVENT_STATUS_LABEL` — `draft: 'rascunho'`, `published: 'publicado'`, `cancelled: 'cancelado'`.
- `formValuesOf(event): Record<'name'|'startsAt'|'venue'|'capacity'|'price', string>` — valores do formulário de
  edição (`toDatetimeLocal`, `formatCents` sem `R$ `, ex.: `150,00`).

### `src/events/organizer-events.ts` (todas recebem `db` e `organizerId`)
- `type OwnEvent = { id; organizerId; name; venue; startsAt: Date; capacity; occupied; priceCents; status; publishedAt; cancelledAt }`
- `listOwnEvents(db, organizerId): Promise<OwnEvent[]>` — `WHERE organizer_id = $org ORDER BY starts_at, created_at`.
- `findOwnEvent(db, organizerId, eventId): Promise<OwnEvent | null>` — `WHERE id = $id AND organizer_id = $org`.
  Usada pela página de gestão, pelos POST e pela F06.
- `createDraftEvent(db, organizerId, input): Promise<{ ok: true; id } | { ok: false; errors }>` — `now()` do banco,
  `validateEventForm`, `INSERT` com `status 'draft'`, `occupied 0`, `newId('evt')`.
- `updateOwnEvent(db, organizerId, eventId, input): Promise<{ ok: true } | { ok: false; reason: 'not_found' | 'cancelled' | 'invalid' | 'capacity_below_occupied'; errors? }>`
  — dono → cancelado → validação → `UPDATE` condicional (seção 6) → zero linhas: relê e decide.
- `publishOwnEvent(db, organizerId, eventId): Promise<'published' | 'already' | 'cancelled' | 'not_found'>`.
- `cancelOwnEvent(db, organizerId, eventId): Promise<'cancelled' | 'already' | 'draft' | 'not_found'>` — dono e
  então `cancelEvent(db, eventId)` (F03); `false` → relê o status.

### `src/events/dashboard.ts`
- `type Dashboard = { confirmed; pending; checkIns; availableSeats; revenueCents; refunded }`
- `getDashboard(db, organizerId, eventId): Promise<Dashboard | null>` — consulta da seção 6; `null` se não for
  do dono. Consumida pela página de gestão (F04) e, depois do check-in, pela F06.

### `src/events/public-events.ts` (para a F05)
- `findPublishedEvent(db, eventId): Promise<(OnSaleEvent) | null>` — mesmo formato de `listOnSaleEvents` (F03),
  só `status = 'published'`. Sem dono: não é da área de organizador.

### `src/http/routes/organizer.ts`
- `organizerRoutes(app, { db })` — `addHook('preHandler', requireOrganizer)`; rotas da seção 5;
  `await app.register(checkinRoutes, { db })`.
- `sendManagementPage(req, reply, db, eventId, opts?: { status?: number; errors?: string[]; values?: FormValues; checkin?: CheckinState })`
  — `findOwnEvent` + `getDashboard`; `null` → `sendNotFound`. Monta cabeçalho, painel, formulários conforme o
  status e `renderCheckinSection(event, opts.checkin)`.
- `sendNotFound(req, reply)` — `404`, `layout({ title: 'Evento não encontrado', body: <h1>Evento não encontrado</h1> })`.
- `dashboardHtml(d: Dashboard): SafeHtml` — markup fixado na seção 3.

### `src/http/routes/checkin-section.ts`
- `export type CheckinState = { message?: string; code?: string }`
- `export function renderCheckinSection(_event: OwnEvent, _state?: CheckinState): SafeHtml` — `html```.
- `export async function checkinRoutes(_app: FastifyInstance, _opts: { db: Db }): Promise<void>` — vazio.

## 5. Contratos de borda

Todas as rotas abaixo ficam em `organizerRoutes`: visitante → `302 /entrar?next=…`; participante → `403`
`Acesso restrito a organizadores` (guards da F02, sem mudança). Todas as páginas com `Cache-Control: no-store`.

| Método e caminho | Sucesso | Erros |
|---|---|---|
| `GET /organizador` | `200`, "Meus eventos": link `Novo evento` para `/organizador/eventos/novo`; uma linha por evento do dono com nome (link `/organizador/eventos/<id>`), data `dd/MM/aaaa HH:mm`, local e status (`rascunho`/`publicado`/`cancelado`); sem eventos: "Nenhum evento por aqui ainda." | — |
| `GET /organizador/eventos/novo` | `200`, formulário `method="post" action="/organizador/eventos/novo"` com `name`, `startsAt` (`datetime-local`), `venue`, `capacity` (`number`, `min=1`), `price` (texto) | — |
| `POST /organizador/eventos/novo` | `303` → `/organizador/eventos/<id>`; evento `draft` do dono | `422` com o formulário, os valores digitados e uma `<p class="erro">` por campo inválido |
| `GET /organizador/eventos/:id` | `200`, página de gestão (abaixo) | `404` `Evento não encontrado` (inexistente ou de outro) |
| `POST /organizador/eventos/:id/editar` | `303` → página de gestão | `404`; `409` cancelado; `422` validação; `409` `Lotação não pode ficar menor que as vagas ocupadas` (página com os valores digitados; nada gravado) |
| `POST /organizador/eventos/:id/publicar` | `303` (de `draft`, ou já publicado sem efeito) | `404`; `409` cancelado |
| `POST /organizador/eventos/:id/cancelar` | `303` (de `published`, ou já cancelado sem efeito) | `404`; `409` rascunho |

Página de gestão (`/organizador/eventos/:id`), nesta ordem:
1. `<h1>` com o nome; data `dd/MM/aaaa HH:mm`, local, preço `R$ 100,00`, lotação e status.
2. Painel (`DASHBOARD`): Confirmados, Pendentes, Check-ins, Vagas disponíveis, Receita (`R$ 0,00`), Estornados.
3. `draft` ou `published`: formulário de edição `action="/organizador/eventos/<id>/editar"` com os cinco campos
   preenchidos (`price` como `100,00`, `startsAt` como `AAAA-MM-DDTHH:MM`).
4. `draft`: formulário `action="…/publicar"` (botão "Publicar", sem campos). `published`: formulário
   `action="…/cancelar"` (botão "Cancelar evento", sem campos). `cancelled`: nenhum dos dois, nem o de edição;
   parágrafo `EVENT_FORM_TEXT.cancelledNoEdit`.
5. `renderCheckinSection(event)` (vazio na F04).

Nenhuma rota nova de CLI/fixture.

## 6. Dados

Tabelas usadas (todas da F01): `events` (leitura e escrita), `tickets` (leitura), `users` (dono, via sessão).

```sql
-- criação (R01, R02)
INSERT INTO events (id, organizer_id, name, venue, starts_at, capacity, price_cents, status, occupied)
VALUES ($id, $org, $name, $venue, $startsAt, $capacity, $priceCents, 'draft', 0);

-- edição (R01, R03, R11): atômica; nunca parte de 'cancelled'
UPDATE events SET name = $name, venue = $venue, starts_at = $startsAt, capacity = $capacity,
       price_cents = $priceCents, updated_at = now()
 WHERE id = $id AND organizer_id = $org AND status IN ('draft','published') AND occupied <= $capacity
RETURNING id;

-- publicação (R02, R11)
UPDATE events SET status = 'published', published_at = now(), updated_at = now()
 WHERE id = $id AND organizer_id = $org AND status = 'draft' RETURNING id;

-- painel (R05, R12)
SELECT e.status, e.capacity, e.occupied,
       count(t.id) FILTER (WHERE t.status = 'confirmed')                              AS confirmed,
       count(t.id) FILTER (WHERE t.status = 'pending')                                AS pending,
       count(t.id) FILTER (WHERE t.status = 'confirmed' AND t.checked_in_at IS NOT NULL) AS check_ins,
       coalesce(sum(t.price_cents) FILTER (WHERE t.status = 'confirmed'), 0)          AS revenue_cents,
       count(t.id) FILTER (WHERE t.status = 'refunded')                               AS refunded
  FROM events e LEFT JOIN tickets t ON t.event_id = e.id
 WHERE e.id = $id AND e.organizer_id = $org
 GROUP BY e.id;
-- Vagas disponíveis = availableSeats({status, capacity, occupied}) → 0 se cancelado
```

- Cancelamento: `cancelEvent(db, id)` da F03 (`docs/arquitetura.md` 4.3), chamado só depois de `findOwnEvent`.
- Invariantes mantidas: I1 e I2 (a edição nunca deixa `capacity < occupied`; o CHECK é a segunda barreira);
  **I4** nenhuma consulta de `src/events/organizer-events.ts` e `dashboard.ts` sem `organizer_id`; **I5** nenhuma
  transição a partir de `cancelled`.

## 7. Testes

- Unitários (`tests/unit/event-rules.test.ts`): `validateEventForm` com dados válidos (preço `100`, `100,00`,
  `100.00` → 10000); data passada, agora e inválida; lotação `0`, `-1`, `1.5`, `abc`, vazia, `1000001`; preço `0`,
  `0,00`, `-10`, `abc`, `10,999`, vazio; nome e local vazios/só espaços; vários erros juntos; `formValuesOf`
  (`150,00`, `2027-01-15T21:00`); rótulos `DASHBOARD` continuam os do brief (`messages.test.ts`).
- Integração (Postgres real, `inject()`), `tests/integration/organizer-events.test.ts`: criar → `draft` do dono
  (campos forjados ignorados); `422` sem gravar; lista só com os do dono; página de gestão com as quatro áreas e
  painel; publicar (e ficar na listagem da API); editar válido; data passada ao editar, inclusive sem mudar o
  campo; reduzir abaixo das ocupadas (com ingressos `pending` e `confirmed`) → `409` e nada gravado; aumentar;
  cancelar com ingressos (`refunded`/`cancelled`); evento cancelado: página sem formulários, POST de editar e
  publicar sem efeito; B em evento de A (GET e os três POST, com corpo válido e inválido) → corpo idêntico ao do
  id inexistente e banco intacto; participante `403`; visitante `302`.
- Integração, `tests/integration/dashboard.test.ts`: os seis números com ingressos inseridos em todos os
  status, check-in, mudança de preço entre compras (Receita `R$ 350,00`), evento cancelado (Vagas 0, Estornados);
  outro dono → `null`.
- Concorrência (`tests/concurrency/capacity-edit.test.ts`): 20 rodadas, cada uma em evento novo com lotação 5:
  10 `purchaseTicket` simultâneas e um `updateOwnEvent` para lotação 3 ao mesmo tempo; resultado sempre
  (edição aceita, lotação 3, 3 compras) ou (edição rejeitada, lotação 5, 5 compras); `checkInvariants` vazio.
- Regressão: suítes da F02 (`guards`, `auth`, `session`, `layout-nav`) e da F03 continuam verdes; o texto
  "Nenhum evento por aqui ainda." continua para organizador sem eventos.
