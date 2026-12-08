# Spec: F05 Vitrine e Meus ingressos

- PRD: `docs/prd.md` (seção 1, brief: R02, R05–R09, R11, R12; seção 4, F05; seção 6, AC-F05-01 a AC-F05-05; seção 7,
  CX-07, CX-08, CX-09) · Arquitetura: `docs/arquitetura.md` (2, 3, 4.1, 4.2, 4.4, 4.6, 4.8, 4.9, 4.10, 4.11)
- Provê: vitrine pública (`/`), página do evento com compra (`/eventos/:id`), `Ingressos esgotados`, "Meus ingressos"
  (`/meus-ingressos`).
- Consome: F02 (sessão de participante, `requireParticipant`, navegação que já leva a `/meus-ingressos`); F03
  (`purchaseTicket`, `listOnSaleEvents`, gateway simulado, status do ingresso, `GET /api/partner/tickets/{id}`); F04
  (eventos criados, publicados, editados e cancelados pelo organizador; `findPublishedEvent`; painel que conta as vendas
  da vitrine).
- CX atribuídos: CX-07 (F02→F05), CX-08 (F03→F05), CX-09 (F04→F05).
- Regras: R02, R05, R06, R07, R08, R09, R11, R12.

## 1. Visão técnica

A F05 troca a página provisória de `/` pela vitrine e acrescenta a página pública do evento, a compra pelo navegador e
"Meus ingressos". Não há regra de venda nova: a compra chama a mesma `purchaseTicket` da API (`channel: 'web'`,
`userId` da sessão), que ocupa a vaga por `UPDATE` condicional e responde sem esperar o gateway. A vitrine lê
`listOnSaleEvents` e `findPublishedEvent` (só `status = 'published'`); "Meus ingressos" é uma consulta nova por
`user_id`, em arquivo próprio de `src/sales/`. Tudo é HTML do servidor, `Cache-Control: no-store`, sem JavaScript:
recarregar mostra o status atual. Nenhuma migration, nenhuma mudança na página de gestão nem em `checkin-section.ts`
(a F06 trabalha lá em paralelo).

## 2. Impacto na arquitetura

- Arquivos novos:
  - `src/sales/my-tickets.ts` (serviço) — `listMyTickets(db, userId)`: ingressos da conta com o evento.
  - `src/http/routes/my-tickets.ts` (HTTP) — `GET /meus-ingressos`; exporta `ticketRowsHtml`.
  - Testes: `tests/unit/storefront-html.test.ts`, `tests/integration/storefront.test.ts`,
    `tests/integration/my-tickets.test.ts`, `tests/concurrency/storefront-burst.test.ts`.
- Arquivos alterados:
  - `src/http/routes/storefront.ts` — substitui o placeholder: `GET /`, `GET /eventos/:id`,
    `POST /eventos/:id/comprar`; exporta `eventCardHtml`, `buyBlockHtml`.
  - `src/http/app.ts` — `storefrontRoutes` passa a receber `{ db, env }`; registra `myTicketsRoutes` com `{ db }`
    (duas linhas; a F06 não muda o registro dela aqui, porque o check-in vive dentro de `organizerRoutes`).
- Não muda: `src/http/layout.ts` (a navegação da F02 já mostra `Meus ingressos` ao participante e a marca leva a `/`;
  nenhum CSS novo é necessário), `src/http/routes/organizer.ts`, `src/http/routes/checkin-section.ts`,
  `src/domain/messages.ts` (já tem `SOLD_OUT`, `TICKET_STATUS_LABEL`, `TEXT.invalidCard`, `TEXT.eventNotFound`),
  `src/http/guards.ts` (já tem `requireParticipant` e `PARTICIPANT_ONLY`), `src/sales/purchase.ts`,
  `src/sales/tickets.ts`, `src/db/**`, `scripts/**`, `README.md`, `AGENTS.md`.
- Dependências novas: nenhuma.

## 3. Decisões técnicas

| Decisão | Escolha | Por quê | Alternativa descartada |
|---|---|---|---|
| Rotas | `GET /`, `GET /eventos/:id`, `POST /eventos/:id/comprar`, `GET /meus-ingressos` | Caminhos do PRD (F05, Provê); a ação de compra tem caminho próprio | `POST /eventos/:id` (mistura página e ação; o 405/404 de outros métodos fica ambíguo) |
| Compra | `purchaseTicket({ db, gateway }, { eventId, cardNumber, buyer: { channel: 'web', userId } })`; gateway `createSimulatedGateway({ scale: env.GATEWAY_DELAY_SCALE })` criado no plugin da vitrine | Uma única função de compra para os dois canais (`docs/arquitetura.md` 4.1): mesma lotação, mesmo preço vigente, mesmo código | Chamar a API de parceiros por HTTP (precisaria de chave e perde o `user_id`) |
| Sucesso | `303` com `Location: /meus-ingressos`, logo depois do commit | R06: a compra nasce pendente e é respondida sem esperar o gateway; recarregar não reenvia o POST | Renderizar "Meus ingressos" na resposta do POST |
| Sem vaga | `409` com a página do evento e `Ingressos esgotados` (`SOLD_OUT`) **no lugar** do formulário, forçado nessa resposta | R07 e AC-F05-04 ("tentativa que perde a última vaga recebe a mesma mensagem"); não depende de reler a disponibilidade | Redirecionar com `?esgotado=1` |
| Cartão | Mesma regra da API (`isValidCardNumber`: string com exatamente 16 dígitos, sem espaços nem separadores), aplicada por `purchaseTicket` antes de tocar no banco. Inválido em evento publicado: `422`, página do evento com `<p class="erro">Cartão inválido</p>` (`TEXT.invalidCard`) e o formulário vazio | Brief: "16 dígitos; fora disso, rejeitada antes de criar o ingresso"; uma regra só nos dois canais; o número do cartão não é persistido nem ecoado | Remover espaços antes de validar (diverge da API) |
| Evento não publicado | `GET /eventos/:id` e `POST …/comprar` de rascunho, cancelado ou id inexistente: `404` com `Evento não encontrado` (`TEXT.eventNotFound`), corpo idêntico nos três casos, sem id, nome nem número | R02 (só publicado aparece e vende); não revela rascunho | Página "evento cancelado" (vazaria nome de rascunho por id) |
| Ordem no POST | guard → `purchaseTicket` (cartão → vaga) → se `invalid_request`, `findPublishedEvent`: `null` → `404`, senão `422`; `event_not_available` → `404`; `sold_out` → `409` | Erro de cartão em evento inexistente não pode renderizar dados de evento | Validar o cartão na rota e consultar o evento antes |
| Visitante | `POST …/comprar` com `requireParticipant` (F02): visitante → `302 /entrar?next=…` (caminho do `Referer` do mesmo host); o formulário aparece para todos | AC-F05-02 ("visitante que tenta comprar é levado ao login"); depois do login o `next` volta à página do evento | Esconder o formulário do visitante e mostrar só "Entrar" (o "tenta comprar" ficaria sem ação) |
| Organizador | Vê vitrine e página do evento; `POST …/comprar` → `403` `Acesso restrito a participantes` (guard da F02), nenhum ingresso; `GET /meus-ingressos` → o mesmo `403` | R06: quem compra na vitrine é o participante | Deixar o organizador comprar |
| Meus ingressos | Só `tickets.user_id = <sessão>`; compra da API (`user_id` nulo) nunca aparece, mesmo com `buyerEmail` igual ao e-mail da conta | Brief: "compras pela API não ficam vinculadas a contas de participante"; R09 "cada ingresso que comprou" | Casar por `buyer_email` |
| Colunas de Meus ingressos | Evento, Data, Status (rótulo de `TICKET_STATUS_LABEL`, minúsculas exatas), Código, Valor pago (`tickets.price_cents`); mais recente primeiro (`created_at desc, id`) | R09 + `docs/arquitetura.md` 4.8; sem `text-transform` (o CSS do layout não tem) | Status em maiúsculas por CSS |
| Ingresso de evento cancelado | Continua listado com `estornado`/`cancelado` (sem filtro por status do evento), sem link para a página do evento | CX-09; a página do evento cancelado é `404` | Esconder ingressos de eventos cancelados |
| Vitrine | `listOnSaleEvents` (exatamente `status = 'published'`, por `starts_at, id`); evento sem vaga continua listado com `Ingressos esgotados` | R02, R07, `docs/arquitetura.md` 4.8 | Esconder esgotados |
| Formatos | Data `dd/MM/aaaa HH:mm` (`formatDateTime`, `America/Sao_Paulo`); preço `R$ 100,00` (`formatCents`, espaço comum); vagas = `availableSeats` (R05) | `docs/arquitetura.md` 4.4 e 4.11 | `Intl.NumberFormat` (espaço não separável) |
| Marcação do card | Cada evento da vitrine é um `<li class="evento">` que começa pelo link do nome (`<a href="/eventos/<id>">nome</a>`), seguido dos dados; nenhum outro link para `/eventos/` de outro evento dentro do card | O contrato recorta o card de um evento a partir do link dele até o link do próximo | Link "Ver evento" no fim do card |
| Serviço de Meus ingressos | Arquivo novo `src/sales/my-tickets.ts` | `src/sales/tickets.ts` é da API e a F06 pode mexer em ingressos em paralelo; arquivo próprio evita conflito | Acrescentar em `tickets.ts` |
| Textos próprios | Constantes locais nos arquivos de rota (`STOREFRONT_TEXT`, `MY_TICKETS_TEXT`: títulos, "Nenhum evento à venda no momento.", "Você ainda não tem ingressos.", rótulos de campos) | `messages.ts` guarda só textos do brief/PRD/arquitetura; evita conflito na wave paralela | Acrescentar em `messages.ts` |
| Layout | Sem mudança | Navegação já pronta na F02; menos conflito com a F06 | Link "Vitrine" na navegação |
| Cache | `sendHtml` (`no-store`) em todas as rotas | `docs/arquitetura.md` 4.9 | — |

## 4. Componentes

- `listMyTickets(db: Db, userId: string): Promise<MyTicket[]>` (`src/sales/my-tickets.ts`) —
  `MyTicket = { id, code, status: TicketStatus, priceCents, createdAt, eventId, eventName, eventStartsAt, eventVenue }`.
  Só ingressos com `user_id = userId`, qualquer status do ingresso e do evento; ordem `created_at desc, id`. Chamado
  por `myTicketsRoutes`.
- `storefrontRoutes(app, { db, env })` (`src/http/routes/storefront.ts`) — as três rotas da vitrine; cria o gateway
  simulado uma vez.
- `eventCardHtml(e: OnSaleEvent): SafeHtml` — `<li class="evento">` da vitrine (link do nome primeiro; Data, Local,
  Preço, Vagas disponíveis; `Ingressos esgotados` se `availableSeats === 0`).
- `buyBlockHtml(e: OnSaleEvent, opts?: { soldOut?: boolean; error?: string }): SafeHtml` — formulário de compra
  (`action="/eventos/<id>/comprar"`, campo `cardNumber`) ou `<p class="esgotado">Ingressos esgotados</p>` no lugar
  dele quando `availableSeats === 0` ou `soldOut`; `error` vira `<p class="erro">`.
- `myTicketsRoutes(app, { db })` (`src/http/routes/my-tickets.ts`) — `GET /meus-ingressos` com `requireParticipant`.
- `ticketRowsHtml(list: MyTicket[]): SafeHtml` — tabela de Meus ingressos (uma `<tr>` por ingresso) ou o texto de
  lista vazia.

## 5. Contratos de borda

Rotas HTML (todas `Content-Type: text/html; charset=utf-8`, `Cache-Control: no-store`):

- `GET /` — sem guard. `200`. `<h1>Eventos à venda</h1>` e `<ul class="vitrine">` com um card por evento publicado:

```html
<li class="evento">
<h2><a href="/eventos/evt_8f2kxxxxxxxx">Jazz no Porão</a></h2>
<dl class="evento"><dt>Data</dt><dd>05/12/2026 21:00</dd><dt>Local</dt><dd>Porão</dd>
<dt>Preço</dt><dd>R$ 100,00</dd><dt>Vagas disponíveis</dt><dd>2</dd></dl>
<!-- só com 0 vagas: --><p class="esgotado">Ingressos esgotados</p>
</li>
```

  Sem eventos: `<p>Nenhum evento à venda no momento.</p>`. Rascunho e cancelado nunca aparecem (nem nome, nem id).
- `GET /eventos/:id` — sem guard.
  - Publicado: `200`, `<h1>nome</h1>`, o mesmo `<dl>` e o bloco de compra: com vaga,
    `<form method="post" action="/eventos/<id>/comprar"><label>Número do cartão <input type="text" name="cardNumber" inputmode="numeric" autocomplete="cc-number" required></label><button type="submit">Comprar</button></form>`;
    sem vaga, `<p class="esgotado">Ingressos esgotados</p>` no lugar do formulário (nenhum `<form>` de compra nem
    campo `cardNumber`).
  - Rascunho, cancelado ou inexistente: `404`, página `Evento não encontrado`, idêntica nos três casos.
- `POST /eventos/:id/comprar` — corpo `application/x-www-form-urlencoded` com `cardNumber`. Guard
  `requireParticipant`: visitante → `302 /entrar` (com `?next=` do `Referer`, se houver); organizador → `403`
  `Acesso restrito a participantes`. Depois:

  | Caso | Resposta | Banco |
  |---|---|---|
  | Compra criada | `303`, `Location: /meus-ingressos` | 1 ingresso `pending`, `channel = 'web'`, `user_id` da sessão, `price_cents` vigente; `occupied + 1`; 1 `gateway_requests` |
  | Cartão sem 16 dígitos (ou campo ausente), evento publicado | `422`, página do evento com `Cartão inválido` e formulário vazio | nada |
  | Evento rascunho, cancelado ou inexistente (com cartão válido ou não) | `404` `Evento não encontrado` | nada |
  | Sem vaga | `409`, página do evento com `Ingressos esgotados` no lugar do formulário | nada |

- `GET /meus-ingressos` — `requireParticipant` (visitante → `302 /entrar?next=%2Fmeus-ingressos`; organizador →
  `403`). `200`, `<h1>Meus ingressos</h1>` e:

```html
<table class="ingressos"><thead><tr><th>Evento</th><th>Data</th><th>Status</th><th>Código</th><th>Valor pago</th></tr></thead>
<tbody><tr><td>Jazz no Porão</td><td>05/12/2026 21:00</td><td><span class="status status-pending">pendente</span></td>
<td><code>K7Q2M9XA</code></td><td>R$ 100,00</td></tr></tbody></table>
```

  Sem ingressos: `<p>Você ainda não tem ingressos.</p>` com link para `/`. Rótulos exatamente `pendente`,
  `confirmado`, `recusado`, `cancelado`, `estornado`.
- API, CLI e fixtures: nada novo (consome `GET /api/partner/tickets/{id}` e `npm run fixture -- event …`).

## 6. Dados

Tabelas usadas (todas da F01): `events`, `tickets`, `gateway_requests`, `users`, `sessions`.

```sql
-- vitrine e página do evento (F03/F04, já existentes): status = 'published'; vagas = capacity - occupied
-- compra: purchaseTicket (docs/arquitetura.md 4.1)
UPDATE events SET occupied = occupied + 1, updated_at = now()
 WHERE id = $id AND status = 'published' AND occupied < capacity RETURNING price_cents;

-- Meus ingressos (novo, src/sales/my-tickets.ts)
SELECT t.id, t.code, t.status, t.price_cents, t.created_at,
       e.id AS event_id, e.name, e.starts_at, e.venue
  FROM tickets t JOIN events e ON e.id = t.event_id
 WHERE t.user_id = $user
 ORDER BY t.created_at DESC, t.id;
```

- Invariantes mantidas: I1 e I2 (só `purchaseTicket` mexe em `occupied`); **I6** nenhuma consulta de "Meus ingressos"
  sem `user_id` da sessão; **I7** nenhuma rota da vitrine mostra ou vende evento que não seja `published`.

## 7. Testes

- Unitários (`tests/unit/storefront-html.test.ts`): `eventCardHtml` com vagas (link do nome primeiro, `R$ 123,45`,
  `dd/MM/aaaa HH:mm`, vagas, sem `Ingressos esgotados`) e com 0 vagas (`Ingressos esgotados`); `buyBlockHtml` com vaga
  (form com `action` e `cardNumber`), sem vaga e com `soldOut` (sem `<form>`, com `Ingressos esgotados`), com `error`;
  `ticketRowsHtml` com os cinco status (rótulos exatos de `TICKET_STATUS_LABEL`), código, valor pago, escape de nome com
  `<script>`, lista vazia.
- Integração (Postgres real, `inject()`, gateway em escala 0,01), `tests/integration/storefront.test.ts`: vitrine sem
  login lista só publicados (de qualquer organizador) com os cinco dados; rascunho e cancelado ausentes; evento lotado
  listado com `Ingressos esgotados`; `no-store`; página do evento com formulário; página de lotado sem formulário;
  rascunho/cancelado/inexistente → `404` com corpos idênticos; visitante no POST → `302 /entrar` sem ingresso;
  organizador → `403` sem ingresso; cartões `123`, 15 e 17 dígitos, com letra, vazio, ausente → `422` sem ingresso, sem
  `gateway_requests` e `occupied` igual; compra válida → `303 /meus-ingressos`, ingresso `pending` `web` com `user_id` e
  preço vigente; última vaga já tomada → `409` com `Ingressos esgotados`; POST em rascunho/cancelado → `404`; preço
  alterado vale para a compra seguinte; `checkInvariants` vazio no fim.
- Integração, `tests/integration/my-tickets.test.ts`: `listMyTickets` devolve só os ingressos da conta, em todos os
  status, inclusive de evento cancelado, na ordem; ingresso da API com o mesmo e-mail não aparece; página com os
  rótulos exatos e códigos; dois participantes não veem os ingressos um do outro; visitante `302`; organizador `403`;
  página sem `text-transform`.
- Concorrência (`tests/concurrency/storefront-burst.test.ts`): mesmo esquema de `tests/concurrency/burst.test.ts`
  (app em porta efêmera, pool `max: 20`), 20 rodadas (um teste por rodada), cada uma em evento novo com lotação 5:
  30 `fetch` simultâneos em `POST /eventos/:id/comprar` com sessão de participante → exatamente 5 × `303`
  (`Location: /meus-ingressos`) e 25 × `409` com `Ingressos esgotados` no corpo; `occupied = 5`; 5 ingressos `web`;
  `checkInvariants` vazio.
- Regressão: suítes da F02 (`guards`, `auth`, `session`, `layout-nav`), da F03 (`purchase`, `partner-api`, `burst`,
  `mixed`) e da F04 continuam verdes; `http.test.ts` atualizado se conferia o texto do placeholder de `/`.
