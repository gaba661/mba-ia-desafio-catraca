# PRD — Catraca

> Documento de produto do MVP da Catraca. Fonte única para specs, planos e contratos das features.
> A seção 1 transcreve o brief da fundadora (texto literal do enunciado do desafio): mensagens, rótulos,
> códigos de erro e o contrato da API valem exatamente como estão lá. As seções 2 a 8 são a divisão em
> features, o grafo, as waves e os critérios de aceite.
>
> Convenções: **AC-Fxx-nn** = critério de aceite da feature; **CX-nn** = critério cross-feature (cobre uma
> aresta do grafo); **(Rnn)** no fim de um critério = regra do brief que ele comprova.
> Decisões técnicas e modelo de dados: `docs/arquitetura.md`.

## 1. Brief

### Quem usa

- Visitante: sem login, vê a vitrine de eventos.
- Participante: cria a própria conta (nome, e-mail e senha), entra, sai, compra ingressos e vê os próprios ingressos.
- Organizador: não se cadastra pelo produto; as contas de organizador vêm da seed. Cria e opera os próprios eventos.
- Parceiro: sistema externo que vende ingressos pela API de parceiros, autenticado por uma chave.

### Status do ingresso

Na interface aparece o rótulo; na API, o valor. Para cada status, o rótulo, o valor na API e quando ele se aplica:

- **pendente** (`pending`): compra criada, aguardando a resposta do gateway
- **confirmado** (`confirmed`): o gateway aprovou
- **recusado** (`declined`): o gateway recusou
- **cancelado** (`cancelled`): estava pendente quando o evento foi cancelado
- **estornado** (`refunded`): estava confirmado quando o evento foi cancelado

Ter passado pelo check-in não é um status: é uma informação à parte (na API, o campo `checkedIn`).

### Regras

**Eventos**

- **R01.** Um evento tem nome, data e hora de início, local, lotação (inteiro, mínimo 1) e preço (em reais, maior que zero). A data de início precisa estar no futuro, ao criar e ao editar.
- **R02.** Todo evento nasce como rascunho. Só evento publicado e não cancelado aparece na vitrine e na listagem da API de parceiros e aceita compras.
- **R03.** A lotação nunca pode ficar menor que as vagas ocupadas (R05). Mudança de preço vale só para as compras feitas depois dela.
- **R04.** Cada evento tem uma página de gestão com endereço (URL) próprio, onde o organizador edita, publica, cancela, faz o check-in e vê o painel.

**Vagas e compra**

- **R05.** Vagas ocupadas são os ingressos pendentes mais os confirmados. Vagas disponíveis são a lotação menos as vagas ocupadas; em evento cancelado, são zero.
- **R06.** Cada compra é de um ingresso, feita pelo participante na vitrine ou pelo parceiro na API. A compra nasce pendente, já ocupa vaga e é respondida sem esperar o gateway.
- **R07.** Sem vaga disponível, a compra é recusada: a vitrine exibe `Ingressos esgotados` (no lugar da compra ou como resposta à tentativa) e a API responde `sold_out`. As vagas ocupadas nunca passam da lotação, nem com compras simultâneas.
- **R08.** Quando o gateway aprova, o ingresso fica confirmado. Quando recusa, fica recusado e a vaga é liberada.
- **R09.** Cada ingresso tem um código único, usado no check-in. Em "Meus ingressos", o participante vê o evento, o status e o código de cada ingresso que comprou.

**Check-in**

- **R10.** Na página de gestão do evento, o organizador informa o código de um ingresso. A primeira situação verdadeira da lista abaixo, seguindo a ordem, define a mensagem exibida. Em evento cancelado, a mensagem `Evento cancelado` pode aparecer no lugar do campo de check-in; se o campo continuar disponível, vale a lista.

1. O código não existe ou é de outro evento: `Ingresso inválido para este evento`
2. O evento está cancelado: `Evento cancelado`
3. O ingresso não está confirmado: `Ingresso não confirmado`
4. O ingresso já passou pelo check-in: `Ingresso já utilizado`
5. Nenhuma das anteriores: `Entrada liberada`

**Cancelamento**

- **R11.** O organizador pode cancelar um evento publicado, e o cancelamento é irreversível: o evento sai da vitrine e da API, não vende mais e não pode ser editado nem republicado. Em até 10 segundos, os ingressos confirmados passam a estornados e os pendentes a cancelados. Resposta do gateway que chegue depois não muda o status de nenhum deles.

**Painel**

- **R12.** A página de gestão mostra o painel do evento, contando as vendas da vitrine e da API com as definições abaixo.

- **Confirmados:** ingressos confirmados, inclusive os que já passaram pelo check-in
- **Pendentes:** ingressos pendentes
- **Check-ins:** ingressos confirmados que já passaram pelo check-in
- **Vagas disponíveis:** conforme R05
- **Receita:** soma do valor pago pelos ingressos confirmados, com o preço vigente no momento de cada compra
- **Estornados:** ingressos estornados

**Acesso**

- **R13.** Na área de organizador, cada organizador só vê e opera os próprios eventos, inclusive quando acessa diretamente o endereço da página de gestão de um evento de outro organizador. Participante e visitante não acessam a área de organizador.

Uma observação sobre R07: garantir a lotação sob compras simultâneas não é abordado no módulo. Pesquisar como garantir essa regra, e como provar que ela vale, faz parte do desafio.

### Gateway de pagamento simulado

O pagamento passa por um gateway externo. No modo padrão do produto, que é o que o avaliador usa, o gateway é simulado e responde conforme o final do número do cartão:

- Final `0001`: aprovado, com resposta entre 2 e 5 segundos
- Final `0002`: recusado, com resposta entre 2 e 5 segundos
- Final `0003`: aprovado, com resposta entre 30 e 40 segundos
- Final `0004`: recusado, com resposta entre 30 e 40 segundos
- Qualquer outro final: recusado, com resposta entre 2 e 5 segundos

O número do cartão tem 16 dígitos (ex.: `4000000000000001`); fora disso, a compra é rejeitada antes de criar o ingresso.

### API de parceiros (contrato fixo)

A API de parceiros tem contrato fixo porque o avaliador conversa com ela pela linha de comando. Toda rota exige o cabeçalho `X-Api-Key` com a chave de parceiro documentada no README; sem ele, ou com chave inválida, a resposta é `401` com `{"error":"unauthorized"}`. Os IDs são strings, no formato que você escolher.

Eventos à venda (publicados e não cancelados), com `availableSeats` igual às vagas disponíveis de R05:

```
GET /api/partner/events

200
[
{
"id": "evt_8f2k",
"name": "Jazz no Porão",
"startsAt": "2026-12-05T21:00:00-03:00",
"priceCents": 10000,
"availableSeats": 2
}
]
```

Compra de um ingresso:

```
POST /api/partner/events/{eventId}/purchases
Content-Type: application/json

{ "buyerEmail": "ana@example.com", "cardNumber": "4000000000000001" }

202
{ "ticketId": "tkt_51xq", "code": "K7Q2M9XA", "status": "pending" }
```

Depois da chave, os erros da compra são verificados nesta ordem: corpo inválido (campo faltando, e-mail mal formado ou cartão sem 16 dígitos) responde `422` com `{"error":"invalid_request"}`; evento inexistente, em rascunho ou cancelado responde `404` com `{"error":"event_not_available"}`; falta de vaga responde `409` com `{"error":"sold_out"}`.

Consulta de um ingresso, de qualquer canal de venda:

```
GET /api/partner/tickets/{ticketId}

200
{ "ticketId": "tkt_51xq", "code": "K7Q2M9XA", "eventId": "evt_8f2k", "status": "confirmed", "checkedIn": false }
```

Ingresso inexistente responde `404` com `{"error":"ticket_not_found"}`. Compras pela API não ficam vinculadas a contas de participante, mas valem para lotação, painel, check-in e cancelamento exatamente como as da vitrine.

### Ordem de verificação dos erros da compra pela API (resumo do contrato acima)

1. Sem `X-Api-Key` ou chave inválida: `401` `{"error":"unauthorized"}` (vale para as três rotas).
2. Corpo inválido (campo faltando, e-mail mal formado ou cartão sem 16 dígitos): `422` `{"error":"invalid_request"}`.
3. Evento inexistente, em rascunho ou cancelado: `404` `{"error":"event_not_available"}`.
4. Falta de vaga: `409` `{"error":"sold_out"}`.
5. Sucesso: `202` `{"ticketId","code","status":"pending"}`.

---

## 2. Resumo do produto

A Catraca vende ingressos para eventos pequenos. Organizadores (contas da seed) criam e operam os próprios eventos; participantes se cadastram e compram na vitrine; parceiros vendem pela API com chave. O pagamento passa por um gateway simulado e assíncrono. O MVP vale pelo que acontece quando as partes se encontram: lotação nunca ultrapassada, cancelamento que estorna e barra a entrada, painel que bate com os ingressos.

## 3. Usuários

Visitante (vê a vitrine), Participante (cadastro, login, compra, Meus ingressos), Organizador (seed; cria e opera os próprios eventos), Parceiro (API com `X-Api-Key`).

## 4. Features

### F01. Fundação e harness
- Provê: comandos `npm run up`, `npm run down`, `npm run gates`; imagem e compose; schema completo e migrations; seed idempotente (organizador A, organizador B, participante, chave de parceiro); layout HTML base e helper `html`; `/health`; configuração por ambiente; CLI de fixtures (`npm run fixture -- event …`, `cancel-event …`); `AGENTS.md`, `CLAUDE.md`, `docs/state.json`, `check-artifacts`.
- Consome: nada.

### F02. Contas e sessão
- Provê: cadastro de participante (`/cadastro`), login (`/entrar`), logout (`/sair`), sessão por cookie, `currentUser`, guards `requireParticipant` e `requireOrganizer`, navegação conforme o papel, entrada protegida da área de organizador (`/organizador`).
- Consome: F01 (tabelas `users` e `sessions`, contas da seed, layout).

### F03. Motor de vendas e API de parceiros
- Provê: `purchaseTicket` (ocupação atômica, ingresso pendente com preço e código), gateway simulado e worker de respostas, `cancelEvent` (transições de R11), consulta de disponibilidade, as três rotas de `/api/partner`, o contador `occupied` e o ciclo de vida do ingresso.
- Consome: F01 (tabelas `events`, `tickets`, `gateway_requests`, `partner_keys`; chave da seed; fixtures de evento; ambiente).

### F04. Eventos do organizador e painel
- Provê: lista dos próprios eventos (`/organizador`), criação em rascunho, página de gestão com URL própria (`/organizador/eventos/:id`) com edição, publicação, cancelamento e painel; isolamento por dono; ponto de extensão na página de gestão para o check-in.
- Consome: F02 (sessão e guard de organizador); F03 (`occupied` para a regra de lotação, ingressos para o painel, `cancelEvent`, listagem da API como canal de venda do que foi publicado).

### F05. Vitrine e Meus ingressos
- Provê: vitrine pública (`/`), página do evento com compra (`/eventos/:id`), `Ingressos esgotados`, "Meus ingressos" (`/meus-ingressos`).
- Consome: F02 (sessão de participante); F03 (`purchaseTicket`, disponibilidade, status do ingresso); F04 (eventos criados, publicados, editados e cancelados pelo organizador; painel que conta as vendas da vitrine).

### F06. Check-in
- Provê: campo de check-in na página de gestão e as cinco mensagens de R10; `checkedIn` verdadeiro na API.
- Consome: F03 (ingressos, código, status, rota de consulta); F04 (página de gestão, escopo por dono, cancelamento, painel).

## 5. Grafo de dependências e waves

| # | Feature | Depende de | Wave |
|---|---|---|---|
| F01 | Fundação e harness | — | 1 |
| F02 | Contas e sessão | F01 | 2 |
| F03 | Motor de vendas e API de parceiros | F01 | 2 |
| F04 | Eventos do organizador e painel | F02, F03 | 3 |
| F05 | Vitrine e Meus ingressos | F02, F03, F04 | 4 |
| F06 | Check-in | F03, F04 | 4 |

```mermaid
graph LR
  F01[F01 Fundação] --> F02[F02 Contas]
  F01 --> F03[F03 Vendas e API]
  F02 --> F04[F04 Eventos e painel]
  F03 --> F04
  F02 --> F05[F05 Vitrine]
  F03 --> F05
  F04 --> F05
  F03 --> F06[F06 Check-in]
  F04 --> F06
```

- **Wave 1:** F01 (fundação; sozinha).
- **Wave 2 (paralela):** F02 ‖ F03. Independentes: uma mexe em contas, a outra em vendas; a F03 usa eventos criados por fixture.
- **Wave 3:** F04.
- **Wave 4 (paralela):** F05 ‖ F06. Conflito esperado e controlado: registro de rotas em `http/app.ts`, navegação do layout, página de gestão.
- F01 é fundação transitiva de F04, F05 e F06; o grafo lista só o consumo direto. São **9 arestas**.
- Regra das waves paralelas: nenhuma migration nova (o schema inteiro nasce na F01).

## 6. Critérios de aceite por feature

### F01
- AC-F01-01: Em um clone limpo, `npm run up` deixa o produto respondendo no endereço impresso, com a seed carregada, sem nenhum outro passo.
- AC-F01-02: `npm run down` encerra tudo que a subida iniciou: nenhum container do projeto em `docker ps` e a porta do produto sem resposta.
- AC-F01-03: Depois de derrubar, `npm run up` sobe de novo sem erro; rodar a seed outra vez (`npm run seed`) não falha nem duplica contas.
- AC-F01-04: `npm run gates` termina com código 0 e executa testes automatizados (unitários, integração e concorrência).
- AC-F01-05: A seed cria dois organizadores, um participante e uma chave de parceiro, com as credenciais do README.
- AC-F01-06: O produto sobe sem nenhuma chave de pagamento ou segredo externo.
- AC-F01-07: `AGENTS.md` traz os comandos de subir, derrubar e gates e o mapa dos artefatos; `CLAUDE.md` aponta para ele.

### F02
- AC-F02-01: Visitante cria conta com nome, e-mail e senha e já sai logado como participante.
- AC-F02-02: E-mail repetido, e-mail mal formado ou senha com menos de 8 caracteres são rejeitados com mensagem, sem criar conta.
- AC-F02-03: Login com credenciais corretas entra; com erradas, mostra "E-mail ou senha inválidos" sem dizer qual errou.
- AC-F02-04: Logout encerra a sessão: a mesma sessão não acessa mais página protegida.
- AC-F02-05: O cadastro pelo produto nunca cria organizador, mesmo com campo de papel forjado na requisição.
- AC-F02-06: Visitante que abre `/organizador` é levado ao login; participante recebe "Acesso restrito a organizadores"; organizador da seed entra (R13).

### F03
- AC-F03-01: `GET /api/partner/events` lista só eventos publicados e não cancelados, com `id`, `name`, `startsAt`, `priceCents` e `availableSeats` (R02).
- AC-F03-02: `POST …/purchases` válido responde `202` com `ticketId`, `code` e `status: "pending"` sem esperar o gateway (R06).
- AC-F03-03: Compra pendente ocupa vaga: `availableSeats` cai na hora, e vagas disponíveis são lotação menos pendentes e confirmados (R05).
- AC-F03-04: Cartão final `0001` fica `confirmed` em até 5 s; final `0002` ou qualquer outro final fica `declined` em até 5 s (R08).
- AC-F03-05: Cartões finais `0003` e `0004` continuam `pending` aos 29 s e estão `confirmed` e `declined`, respectivamente, aos 45 s; a recusa devolve a vaga (R05, R08).
- AC-F03-06: Sem vaga, a compra responde `409 {"error":"sold_out"}` (R07).
- AC-F03-07: Em duas rodadas, cada uma em evento novo com lotação 5, 30 compras simultâneas resultam em exatamente 5 respostas `202` e 25 `409`, e as vagas ocupadas nunca passam da lotação (R07).
- AC-F03-08: Cada ingresso tem código único; `GET /api/partner/tickets/{id}` devolve `ticketId`, `code`, `eventId`, `status`, `checkedIn`; inexistente responde `404 {"error":"ticket_not_found"}` (R09).
- AC-F03-09: Sem `X-Api-Key` ou com chave inválida, as três rotas respondem `401 {"error":"unauthorized"}`; depois da chave, os erros da compra saem na ordem `422 invalid_request` → `404 event_not_available` → `409 sold_out`.
- AC-F03-10: Cancelado um evento, em até 10 s os confirmados estão `refunded` e os pendentes `cancelled`, o evento sai da listagem, novas compras respondem `404 event_not_available`, e a resposta do gateway que chega depois não muda nenhum status (R11).

### F04
- AC-F04-01: O organizador cria evento com nome, data e hora, local, lotação (inteiro ≥ 1) e preço em reais (> 0); valores fora disso são rejeitados com mensagem (R01).
- AC-F04-02: Data de início no passado é rejeitada ao criar e ao editar (R01).
- AC-F04-03: Todo evento nasce como rascunho; publicar o torna vendável (R02).
- AC-F04-04: Cada evento tem página de gestão com URL própria, com edição, publicação, cancelamento e painel (R04).
- AC-F04-05: Reduzir a lotação abaixo das vagas ocupadas é rejeitado; aumentar é aceito (R03).
- AC-F04-06: Mudança de preço vale só para compras feitas depois dela (R03).
- AC-F04-07: O painel mostra Confirmados, Pendentes, Check-ins, Vagas disponíveis, Receita e Estornados conforme as definições de R12; em evento cancelado, Vagas disponíveis é 0 (R12).
- AC-F04-08: O organizador cancela um evento publicado; o cancelamento é irreversível (R11).
- AC-F04-09: Evento cancelado não pode ser editado nem republicado, nem por requisição direta (R11).
- AC-F04-10: A lista da área de organizador mostra só os eventos do organizador logado (R13).

### F05
- AC-F05-01: A vitrine, sem login, lista só eventos publicados e não cancelados, com nome, data, local, preço e vagas (R02).
- AC-F05-02: Visitante que tenta comprar é levado ao login; cartão fora de 16 dígitos é rejeitado sem criar ingresso.
- AC-F05-03: Participante compra um ingresso; a compra nasce pendente e ele é levado a "Meus ingressos" sem esperar o gateway (R06).
- AC-F05-04: Sem vaga, a vitrine exibe `Ingressos esgotados` no lugar da compra, e uma tentativa que perde a última vaga recebe a mesma mensagem (R07).
- AC-F05-05: "Meus ingressos" mostra evento, status (rótulo do brief) e código de cada ingresso do participante, e só os dele (R09).

### F06
- AC-F06-01: Código inexistente ou de outro evento resulta em `Ingresso inválido para este evento` (R10).
- AC-F06-02: Em evento cancelado, código de ingresso do evento resulta em `Evento cancelado` (R10).
- AC-F06-03: Ingresso pendente, recusado, cancelado ou estornado em evento não cancelado resulta em `Ingresso não confirmado` (R10).
- AC-F06-04: Ingresso confirmado que já passou pelo check-in resulta em `Ingresso já utilizado` (R10).
- AC-F06-05: Ingresso confirmado sem check-in resulta em `Entrada liberada` e fica marcado; a ordem das verificações é a de R10 (R10).

## 7. Critérios cross-feature (um ou mais por aresta)

| ID | Aresta | Critério | Contrato |
|---|---|---|---|
| CX-01 | F01→F02 | As três contas criadas pela seed entram pelo login com as credenciais do README, inclusive depois de `npm run down` + `npm run up` e de rodar a seed de novo. | F02 |
| CX-02 | F01→F03 | A partir de clone limpo e sem chave de pagamento, a chave de parceiro da seed autentica as três rotas e um evento publicado por fixture é listado e vendido. | F03 |
| CX-03 | F02→F04 | Com as sessões da F02: o organizador B não vê o evento de A na lista, e a URL de gestão de A não exibe nome, números nem ingressos para B, para o participante da seed nem para visitante; POST de edição, publicação e cancelamento de B no evento de A não altera nada (R13). | F04 |
| CX-04 | F03→F04 | Evento criado pelo organizador não aparece em `GET /api/partner/events` enquanto rascunho; publicado, aparece com `availableSeats` igual à lotação e `priceCents` igual ao preço (R02). | F04 |
| CX-05 | F03→F04 | Compras feitas pela API em evento do organizador contam no painel (Confirmados, Pendentes, Vagas disponíveis); a Receita soma o preço vigente em cada compra após uma mudança de preço; reduzir a lotação abaixo das vagas ocupadas por essas compras é rejeitado (R03, R12). | F04 |
| CX-06 | F03→F04 | Cancelar pela página de gestão um evento com um ingresso confirmado e um pendente (cartão lento) comprados pela API: em até 10 s a API mostra `refunded` e `cancelled`, o evento sai da listagem, compra responde `404 event_not_available`; aos 45 s o pendente continua `cancelled`; painel: Confirmados 0, Pendentes 0, Vagas disponíveis 0, Receita R$ 0,00, Estornados 1 (R11, R12). | F04 |
| CX-07 | F02→F05 | Conta criada pela interface compra na vitrine e vê em "Meus ingressos" só os próprios ingressos (outro participante não vê os dela) (R09). | F05 |
| CX-08 | F03→F05 | Vitrine e API dividem a mesma lotação: com lotação 2, uma compra na vitrine e uma pela API esgotam o evento (vitrine `Ingressos esgotados`, API `409 sold_out`); recusa pelo gateway devolve a vaga à vitrine; o ingresso da vitrine fica `confirmado` em até 5 s e é consultável em `GET /api/partner/tickets/{id}` (R05, R06, R07, R08). | F05 |
| CX-09 | F04→F05 | Rascunho do organizador fica fora da vitrine, publicado aparece e cancelado some; preço alterado pelo organizador aparece na vitrine e vale para a compra seguinte; compra feita na vitrine conta no painel e na Receita; ingresso de evento cancelado aparece como `estornado` em "Meus ingressos" (R02, R11, R12). | F05 |
| CX-10 | F03→F06 | Código de ingresso comprado pela API e confirmado resulta em `Entrada liberada` e `checkedIn: true` na consulta da API; código de ingresso ainda pendente (cartão lento) ou recusado resulta em `Ingresso não confirmado` (R10). | F06 |
| CX-11 | F04→F06 | O check-in só opera na página de gestão do dono (B não consegue fazer check-in em evento de A); código de ingresso de outro evento resulta em `Ingresso inválido para este evento`; `Entrada liberada` aumenta Check-ins em 1 sem mudar Confirmados; depois do cancelamento pela página de gestão, o código resulta em `Evento cancelado` (R10, R12, R13). | F06 |

Cobertura de arestas: F01→F02 (CX-01), F01→F03 (CX-02), F02→F04 (CX-03), F03→F04 (CX-04, 05, 06), F02→F05 (CX-07), F03→F05 (CX-08), F04→F05 (CX-09), F03→F06 (CX-10), F04→F06 (CX-11).

## 8. Fora de escopo

- Deploy e qualquer ambiente além do local; HTTPS.
- Gateway real, e-mail, notificações; persistir número de cartão.
- App mobile e qualidade visual; JavaScript no cliente e atualização em tempo real (recarregar basta).
- Cadastro, edição ou recuperação de conta de organizador pelo produto; recuperação de senha; verificação de e-mail.
- Mais de um ingresso por compra, mapa de assentos, cancelamento ou transferência pelo participante.
- Despublicar evento, excluir evento, reabrir evento cancelado.
- Gestão de chaves de parceiro pelo produto, limite de requisições, paginação e idempotência de compra na API.
- Fuso horário configurável (fixo em `America/Sao_Paulo`); regras para evento cuja data já passou.
- Proteção CSRF além de `SameSite=Lax`.
