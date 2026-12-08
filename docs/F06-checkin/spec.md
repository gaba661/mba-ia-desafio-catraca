# Spec: F06 Check-in

- PRD: `docs/prd.md` (seção 1, brief: R10, R12, R13; seção 4, F06; seção 6, AC-F06-01 a AC-F06-05; seção 7,
  CX-10 e CX-11) · Arquitetura: `docs/arquitetura.md` (2, 3, 4.3, 4.5, 4.6, 4.9, 4.10)
- Provê: campo de check-in na página de gestão e as cinco mensagens de R10; `checkedIn` verdadeiro na API.
- Consome: F03 (ingressos, código, status, rota de consulta); F04 (página de gestão, escopo por dono,
  cancelamento, painel).
- CX atribuídos: CX-10 (F03→F06), CX-11 (F04→F06). Consumidores: nenhum (fluxo final, passos 10, 11 e 14).
- Regras: R10, R12, R13 (e R05/R11 como estado de entrada: ingresso pendente, recusado, estornado, cancelado).

## 1. Visão técnica

A F06 preenche o ponto de extensão que a F04 deixou na página de gestão (`src/http/routes/checkin-section.ts`):
um formulário com o código do ingresso e a rota `POST /organizador/eventos/:id/checkin`. A decisão entre as
cinco mensagens é uma função pura (`src/domain/checkin.ts`) na ordem de R10; o serviço
(`src/events/checkin.ts`) trava a linha do evento do dono, lê o ingresso pelo código normalizado, decide e,
quando a decisão é `Entrada liberada`, grava `checked_in_at` com um `UPDATE` condicional. A resposta é a própria
página de gestão (`sendManagementPage` da F04) com a mensagem; o painel e a API de parceiros já leem
`checked_in_at` (F04 e F03), sem mudança. Nenhuma migration, nenhuma rota fora da área de organizador.

## 2. Impacto na arquitetura

- Arquivos novos:
  - `src/domain/checkin.ts` (domínio puro) — `decideCheckin`, `CHECKIN_MESSAGE`, tipos `CheckinOutcome` e
    `CheckinTicket`.
  - `src/events/checkin.ts` (serviço, área de organizador, sempre com `organizerId`) — `checkInByCode`.
  - Testes: `tests/unit/checkin.test.ts`, `tests/integration/checkin.test.ts`,
    `tests/concurrency/checkin-race.test.ts`.
- Arquivos alterados:
  - `src/http/routes/checkin-section.ts` — `renderCheckinSection` passa a desenhar o formulário e a mensagem;
    `checkinRoutes` ganha a rota `POST /organizador/eventos/:id/checkin`.
- Não muda (wave 4 em paralelo com a F05): `src/http/app.ts` (o plugin já está registrado: `organizerRoutes`
  faz `await app.register(checkinRoutes, { db })` depois do `addHook('preHandler', requireOrganizer)`),
  `src/http/routes/organizer.ts`, `src/http/layout.ts`, `src/http/routes/storefront.ts`,
  `src/domain/messages.ts` (já tem `CHECKIN` com os cinco literais), `src/domain/ticket-code.ts` (já tem
  `normalizeTicketCode`), `src/events/dashboard.ts` (já conta Check-ins), `src/sales/**` (`findTicket` já
  devolve `checkedIn`), `src/db/**`, `scripts/**`, `README.md`, `AGENTS.md`.
- Dependências novas: nenhuma.

## 3. Decisões técnicas

| Decisão | Escolha | Por quê | Alternativa descartada |
|---|---|---|---|
| Onde mora a regra | `decideCheckin` pura em `domain/checkin.ts`; SQL em `events/checkin.ts`; a rota só monta HTML | Camadas de `docs/arquitetura.md` 2 (lint barra SQL em `http/routes` e banco em `domain`) | Decidir dentro da consulta SQL (ordem de R10 escondida em `CASE`) |
| Ordem das verificações | (1) ingresso inexistente ou de outro evento → `Ingresso inválido para este evento`; (2) evento cancelado → `Evento cancelado`; (3) status ≠ `confirmed` → `Ingresso não confirmado`; (4) `checked_in_at` preenchido → `Ingresso já utilizado`; (5) `Entrada liberada` | R10 literal ("a primeira situação verdadeira, seguindo a ordem") | Olhar o ingresso antes do evento (deixaria estornado de evento cancelado sair como "não confirmado") |
| Serviço em `events/` | `src/events/checkin.ts` | É operação da área de organizador: toda consulta leva `organizer_id` (I4), como `organizer-events.ts` | `src/sales/` (vendas não conhecem dono; teria de receber o dono de fora) |
| Busca do ingresso | `SELECT … FROM tickets WHERE code = $code` (código é `UNIQUE`); a comparação `ticket.event_id = $evento` fica em `decideCheckin` | A regra (1) fica testável na função pura | `WHERE code = $code AND event_id = $evento` (a função pura não veria "de outro evento") |
| Normalização | `normalizeTicketCode` da F03 (`trim` + maiúsculas) antes da busca; vazio depois do `trim` = inexistente | `docs/arquitetura.md` 4.5; código digitado à mão | Exigir digitação exata |
| Trava | Transação; primeiro `SELECT … FROM events WHERE id = $evento AND organizer_id = $org FOR UPDATE`, depois o ingresso | Regra de `AGENTS.md` (trava o evento primeiro, como compra, worker e cancelamento); check-in e cancelamento simultâneos ficam em fila: ou o check-in vê o evento publicado e marca antes do estorno, ou vê o evento cancelado | Sem trava do evento (check-in poderia decidir com o evento ainda publicado e marcar depois do estorno) |
| Marcação | `UPDATE tickets SET checked_in_at = now(), updated_at = now() WHERE id = $t AND event_id = $evento AND status = 'confirmed' AND checked_in_at IS NULL RETURNING id`; zero linhas → relê o ingresso e decide de novo (até 3 vezes); nunca devolve `allowed` sem a linha atualizada | `docs/arquitetura.md` 4.10; dois check-ins simultâneos do mesmo código: exatamente um `Entrada liberada` | Ler, conferir e gravar sem condição (dois "liberada") |
| Dono | Evento inexistente ou de outro organizador → `sendNotFound` (F04): `404` `Evento não encontrado`, corpo idêntico ao do id inexistente, antes de olhar o código | R13 e `docs/arquitetura.md` 4.6; não revela se o evento ou o código existem | `403` (revela que o evento existe) |
| Guard | Rota registrada em `checkinRoutes`, dentro de `organizerRoutes`: herda `requireOrganizer` (visitante `302 /entrar`, participante `403` `Acesso restrito a organizadores`) | Ponto de extensão da F04, sem tocar em `organizer.ts` | Guard próprio na rota |
| Resposta | `200` com a página de gestão do evento (`sendManagementPage(req, reply, db, id, { checkin: { message } })`) para as cinco mensagens | Todas são resultado normal da operação; a página volta com o painel já atualizado e o campo pronto para o próximo código; sem estado no servidor | `303` com `?msg=` (a mensagem viraria parâmetro forjável) ou `409`/`422` para as recusas |
| Evento cancelado | O formulário continua na página (inclusive em evento cancelado) e vale a lista: código inválido → `Ingresso inválido para este evento`; qualquer ingresso do evento → `Evento cancelado` | R10 ("se o campo continuar disponível, vale a lista"); `docs/arquitetura.md` 4.10 | Trocar o campo pela mensagem `Evento cancelado` (o PRD permite, a arquitetura fixou o campo) |
| Rascunho | Formulário presente também em rascunho; sem ingressos possíveis, todo código cai em (1) | Uma regra só para a seção | Esconder em rascunho |
| Mensagem na página | Só depois do POST, num `<p class="checkin-resultado" role="status">` com o texto exato de `CHECKIN` e nada mais no elemento; o `GET` da página nunca mostra nenhum dos cinco textos | Contratos procuram o literal; recarregar a página não repete a mensagem | Guardar a última mensagem na sessão (flash) |
| Literais reservados | A seção nunca escreve os cinco textos fora do resultado (título "Check-in", rótulo "Código do ingresso", botão "Fazer check-in"); o título não é `Check-ins` (rótulo do painel, que aparece uma vez só na página) | Evita falso positivo nos contratos e no leitor do painel | Texto de ajuda listando as mensagens |
| Eco do código | O campo volta vazio depois de qualquer resultado; o código digitado não é reescrito na página | Pronto para o próximo ingresso; nada de refletir entrada arbitrária | Repetir o código no campo |
| Tamanho e conteúdo do código | Qualquer texto é aceito no corpo (sem validação de formato); passa por `normalizeTicketCode` e vira parâmetro da consulta; corpo sem `code` = vazio | Código que não existe é a situação (1), não um erro de formulário; parâmetro do driver evita injeção; nunca `5xx` | `422` para formato inválido (mensagem fora do brief) |
| Painel | Nenhuma mudança: `getDashboard` (F04) já conta `Check-ins` = confirmados com `checked_in_at`; Confirmados não muda no check-in | R12; o check-in não é status | Coluna nova ou contador |
| API | Nenhuma mudança: `findTicket` (F03) já devolve `checkedIn: checked_in_at !== null` | Brief: "Ter passado pelo check-in não é um status" | — |
| CSRF / token | Formulário sem token, como os da F04 | Fora de escopo (PRD 8: além de `SameSite=Lax`) | Token de formulário |

## 4. Componentes

### `src/domain/checkin.ts`
- `type CheckinOutcome = 'invalid' | 'event_cancelled' | 'not_confirmed' | 'already_used' | 'allowed'`
- `type CheckinTicket = { eventId: string; status: TicketStatus; checkedIn: boolean }`
- `decideCheckin(eventId: string, eventStatus: EventStatus, ticket: CheckinTicket | null): CheckinOutcome` —
  `ticket === null || ticket.eventId !== eventId` → `invalid`; `eventStatus === 'cancelled'` →
  `event_cancelled`; `ticket.status !== 'confirmed'` → `not_confirmed`; `ticket.checkedIn` → `already_used`;
  senão `allowed`. Sem I/O.
- `CHECKIN_MESSAGE: Readonly<Record<CheckinOutcome, string>>` — `invalid: CHECKIN.invalid`,
  `event_cancelled: CHECKIN.eventCancelled`, `not_confirmed: CHECKIN.notConfirmed`,
  `already_used: CHECKIN.alreadyUsed`, `allowed: CHECKIN.allowed` (os literais continuam só em `messages.ts`).

### `src/events/checkin.ts`
- `checkInByCode(db: Db, organizerId: string, eventId: string, rawCode: unknown): Promise<CheckinOutcome | 'not_found'>`
  — numa transação: trava o evento do dono (`FOR UPDATE`); não achou → `'not_found'`; `code` =
  `typeof rawCode === 'string' ? normalizeTicketCode(rawCode) : ''`; busca o ingresso pelo código (vazio →
  `null` sem consultar); `decideCheckin`; se `allowed`, `UPDATE` condicional (seção 6); zero linhas → relê e
  decide de novo (até 3 tentativas; esgotou → erro). Chamado só pela rota de check-in.

### `src/http/routes/checkin-section.ts`
- `type CheckinState = { message?: string; code?: string }` (inalterado; `code` não é usado).
- `renderCheckinSection(event: OwnEvent, state?: CheckinState): SafeHtml` — markup da seção 5.
- `checkinRoutes(app, { db })` — `POST /organizador/eventos/:id/checkin`: lê `code` do corpo (form
  urlencoded), chama `checkInByCode(db, req.currentUser!.id, id, code)`; `'not_found'` → `sendNotFound`; senão
  `sendManagementPage(req, reply, db, id, { checkin: { message: CHECKIN_MESSAGE[outcome] } })` (status `200`).
  Importa `sendManagementPage` e `sendNotFound` de `./organizer.js` (import circular só de funções, usado em
  tempo de execução; ESM resolve).

## 5. Contratos de borda

Rota nova (dentro de `organizerRoutes`: visitante → `302 /entrar…`; participante → `403` `Acesso restrito a
organizadores`; páginas com `Cache-Control: no-store`):

| Método e caminho | Corpo | Resposta |
|---|---|---|
| `POST /organizador/eventos/:id/checkin` | `application/x-www-form-urlencoded`, campo `code` | Evento do dono: `200`, página de gestão do evento com o painel atualizado e `<p class="checkin-resultado" role="status">` com exatamente uma das mensagens abaixo. Evento inexistente ou de outro organizador: `404` `Evento não encontrado` (idêntico ao da F04, nada gravado). |

Mensagens (literais do brief, `src/domain/messages.ts`), primeira verdadeira na ordem:
1. código inexistente (inclusive vazio) ou de ingresso de outro evento (do mesmo ou de outro organizador):
   `Ingresso inválido para este evento`
2. evento cancelado: `Evento cancelado`
3. ingresso `pending`, `declined`, `cancelled` ou `refunded`: `Ingresso não confirmado`
4. ingresso `confirmed` com check-in: `Ingresso já utilizado`
5. ingresso `confirmed` sem check-in: `Entrada liberada` — grava `checked_in_at`; o painel passa a mostrar
   Check-ins + 1 com Confirmados igual; `GET /api/partner/tickets/{id}` passa a responder `"checkedIn":true`.

Seção na página de gestão (`GET /organizador/eventos/:id`, em qualquer status do evento, depois das ações da F04):

```html
<section class="checkin"><h2>Check-in</h2>
<form method="post" action="/organizador/eventos/<id>/checkin">
<label>Código do ingresso <input type="text" name="code" autocomplete="off"></label>
<button type="submit">Fazer check-in</button>
</form>
<!-- só na resposta do POST: -->
<p class="checkin-resultado" role="status">Entrada liberada</p>
</section>
```

Nenhum comando novo de CLI/fixture.

## 6. Dados

Tabelas (todas da F01): `events` (leitura com trava), `tickets` (leitura; escrita só de `checked_in_at` e
`updated_at`). Nenhuma migration.

```sql
-- 1. evento do dono, travado (R13; ordem de travas de AGENTS.md)
SELECT id, status FROM events WHERE id = $evento AND organizer_id = $org FOR UPDATE;

-- 2. ingresso pelo código normalizado (UNIQUE)
SELECT id, event_id, status, checked_in_at FROM tickets WHERE code = $code;

-- 3. marcação atômica (R10, item 5)
UPDATE tickets SET checked_in_at = now(), updated_at = now()
 WHERE id = $ticket AND event_id = $evento AND status = 'confirmed' AND checked_in_at IS NULL
RETURNING id;
-- zero linhas: volta ao passo 2 e decide de novo
```

- Invariantes: I1/I2 intocadas (o check-in não mexe em `occupied` nem em `status`); **I4** a consulta do evento
  leva `organizer_id`; **I6 (nova, só desta feature)** `checked_in_at` só é preenchido em ingresso `confirmed`
  de evento `published` e nunca é sobrescrito nem apagado (o estorno posterior mantém o registro).

## 7. Testes

- Unitários (`tests/unit/checkin.test.ts`): `decideCheckin` em tabela exaustiva — `null`; ingresso de outro
  evento em cada combinação de status do evento × status do ingresso × `checkedIn` (sempre `invalid`); evento
  `cancelled` com ingresso do evento em cada status × `checkedIn` (sempre `event_cancelled`); evento
  `published`/`draft` com `pending`, `declined`, `cancelled`, `refunded`, com e sem check-in (`not_confirmed`);
  `confirmed` com check-in (`already_used`) e sem (`allowed`); `CHECKIN_MESSAGE` igual a `CHECKIN`;
  `normalizeTicketCode('  k7q2m9xa\t')` → `K7Q2M9XA`.
- Integração (Postgres real, `inject()`), `tests/integration/checkin.test.ts`: as cinco mensagens pela rota,
  com ingressos criados por `purchaseTicket` + gateway em escala de teste (pendente, recusado, confirmado) e
  estados `refunded`/`cancelled` montados por SQL; código em minúsculas com espaços; código vazio, só espaços,
  `' OR '1'='1`, 300 caracteres e id do ingresso no lugar do código → `invalid` sem `5xx`; código de outro evento
  do mesmo dono e de outro dono → `invalid` sem marcar nada; evento cancelado (via `cancelOwnEvent`): formulário
  presente no `GET`, `Evento cancelado` para confirmado/estornado com e sem check-in, pendente/cancelado e
  recusado, `invalid` para código inexistente e de outro evento; `checked_in_at` gravado uma vez e igual depois de
  `already_used`; `GET` da página sem nenhum dos cinco textos; painel: Check-ins + 1 e Confirmados igual;
  `GET /api/partner/tickets/:id` com `checkedIn: true`; B no evento de A (corpo idêntico ao do id inexistente,
  nada gravado); participante `403`; visitante `302`; `checkInvariants` vazio no fim.
- Concorrência (`tests/concurrency/checkin-race.test.ts`): 20 rodadas, cada uma em evento novo com um ingresso
  confirmado: 10 `checkInByCode` simultâneos do mesmo código → exatamente 1 `allowed` e 9 `already_used`; 20
  rodadas de `checkInByCode` simultâneo a `cancelOwnEvent`: `allowed` ⇒ `checked_in_at` preenchido; resultado
  `event_cancelled` ⇒ `checked_in_at` nulo; ingresso termina `refunded`; `checkInvariants` vazio.
- Regressão: suítes da F03 (`partner-api`, `cancel`, `purchase`) e da F04 (`organizer-events`, `dashboard`,
  `capacity-edit`) continuam verdes; o painel da F04 segue com cada rótulo uma vez na página.
