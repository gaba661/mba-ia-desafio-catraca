# Fluxo do avaliador pela interface (passos 2 a 14)

- **Data (UTC):** 2026-12-08, das 17:18:49Z às 17:23:36Z
- **Endereço:** `$WEB` = `$API` = http://localhost:27070
- **Ferramenta:** Claude Code + playwright-cli (navegador Chromium headless); partes de API com `curl` e `X-Api-Key` na linha de comando
- **Modelo:** Claude Sonnet 5.5 (`claude-sonnet-5-5`)
- **Avaliador:** sessão nova, sem contexto anterior, sem ler `src/` nem `tests/`. Nada no produto foi corrigido nem alterado.
- **Sufixo dos nomes:** `UI-2026-12-08T17-18-40Z`
- **Evidências:** `docs/validacao-final/ui-2026-12-08T17-18-40Z/` (`passo-NN-*.png` = screenshots, `passo-NN-*.txt` = saídas de curl com carimbo de tempo)
- **Tempos:** medidos com `date +%s`; as esperas de 45 s foram feitas com um laço `until [ $(date +%s) -ge $((t+45)) ]`.

Observação sobre o ambiente: enquanto esta avaliação rodava, outro processo (`npm run flow` / `npm run burst`) criava eventos "Fluxo 261208171824 …" e "Rajada 20261208142012-…" no mesmo produto. Isso não afetou os eventos desta avaliação, que têm nomes únicos, e mostra que os resultados se mantiveram com carga concorrente.

## Identificadores

| Item | Valor |
|---|---|
| E1 | `evt_sktj4pad77yz` (organizador A) |
| C1 | `4KDHG6JR` (participante novo `ui-2026-12-08t17-18-40z@example.com`, comprado na vitrine) |
| T2 / C2 | `tkt_or2tejztm5uc` / `9U526TCX` (cartão …0004) |
| T3 | `tkt_7fvgw27ow5le` / `8AHMG2AX` |
| T4 | `tkt_vzkb3pxutvpp` / `QK3ZTX97` |
| E2 / C3 | `evt_uxhcexree42o` (organizador B) / `M93FE2FU` (`tkt_7gzsvep2q2zr`) |
| E3 | `evt_awepvyztexwk` (organizador A) |
| T5 | `tkt_kwepcgrglmoq` / `S7PSVQU5` (cartão …0003) |
| T6 / C6 | `tkt_6ikraepio223` / `9NXC57RU` (cartão …0001) |

## Passos

### Passo 2 — E1 em rascunho fica fora da vitrine e da API — **OK**
- **O que fiz:** entrei como organizador A em `/entrar`, abri "Novo evento" e criei "E1 UI-2026-12-08T17-18-40Z" (15/01/2027 20:00, lotação 2, preço 100,00) com "Criar rascunho". Saí, abri a vitrine `/` e chamei `GET /api/partner/events`.
- **Esperado:** E1 criado como rascunho, sem aparecer na vitrine nem na API.
- **Observado:** a página de gestão `/organizador/eventos/evt_sktj4pad77yz` mostrou Status "rascunho" e o botão "Publicar". A vitrine (deslogado) listou só o evento "Fluxo … E1" do outro processo. A API respondeu 200 sem `evt_sktj4pad77yz`.
- **Evidência:** `passo-02-form-e1.png`, `passo-02-e1-rascunho-gestao.png`, `passo-02-vitrine-deslogado.png`, `passo-02-api-listagem.txt`

### Passo 3 — data de ontem é rejeitada — **OK**
- **O que fiz:** como A, preenchi o formulário de novo evento com data 2026-12-07T20:00 (ontem) e enviei.
- **Esperado:** criação rejeitada.
- **Observado:** o formulário voltou (resposta HTTP 422 no console do navegador) com a mensagem "A data de início precisa estar no futuro", mantendo os valores digitados. "Meus eventos" não ganhou evento "Ontem …".
- **Evidência:** `passo-03-data-ontem-rejeitada.png`, `passo-03-lista-sem-evento-ontem.png`

### Passo 4 — publicar E1 — **OK**
- **O que fiz:** na gestão de E1, cliquei "Publicar". Saí, abri a vitrine e chamei a listagem da API.
- **Esperado:** E1 na vitrine e na API com `availableSeats` 2 e `priceCents` 10000.
- **Observado:** Status "publicado". A vitrine mostrou E1 com R$ 100,00 e "Vagas disponíveis 2". A API trouxe `{"id":"evt_sktj4pad77yz",…,"priceCents":10000,"availableSeats":2}`.
- **Evidência:** `passo-04-e1-publicado-gestao.png`, `passo-04-vitrine-com-e1.png`, `passo-04-api-listagem.txt`

### Passo 5 — conta nova compra na vitrine; pendente → confirmado — **OK**
- **O que fiz:** em `/cadastro`, criei a conta "Participante UI 171840". Logado com ela, abri `/eventos/evt_sktj4pad77yz`, informei o cartão 4000000000000001 e cliquei "Comprar" (t0 = 1796750409).
- **Esperado:** em "Meus ingressos", o ingresso aparece pendente e, em até 5 s (recarregando), confirmado.
- **Observado:** a compra levou direto a `/meus-ingressos`, com a linha "E1 … · pendente · 4KDHG6JR · R$ 100,00" em t ≈ 2 s. No primeiro recarregamento, em t = 6 s, já aparecia "confirmado". Esses 6 s vêm da latência entre as chamadas da ferramenta (o primeiro recarregamento possível foi em 6 s): o status já estava confirmado nessa primeira verificação, e o gateway do brief responde em 2 a 5 s. C1 = `4KDHG6JR`.
- **Evidência:** `passo-05-cadastro.png`, `passo-05-meus-ingressos-pendente.png`, `passo-05-meus-ingressos-confirmado.png`

### Passo 6 — compra pela API com cartão …0004 — **OK**
- **O que fiz:** `POST /api/partner/events/$E1/purchases` com `t2@example.com` / 4000000000000004 (t6 = 1796750422, 17:20:22Z), seguido da listagem.
- **Esperado:** 202 `pending`; E1 com `availableSeats` 0.
- **Observado:** `HTTP 202 {"ticketId":"tkt_or2tejztm5uc","code":"9U526TCX","status":"pending"}`; E1 na listagem com `"availableSeats":0`.
- **Evidência:** `passo-06-compra-t2.txt`

### Passo 7 — esgotado antes de 30 s — **OK**
- **O que fiz:** em t = 0 s após o passo 6, `POST` de compra com 4000000000000001. Em t = 1 s, com o participante do passo 5 ainda logado, abri a página de E1 na vitrine.
- **Esperado:** 409 `sold_out`; a vitrine exibe `Ingressos esgotados`.
- **Observado:** `HTTP 409 {"error":"sold_out"}`. A página de E1 mostrou "Vagas disponíveis 0" e "Ingressos esgotados", sem o formulário de compra.
- **Evidência:** `passo-07-compra-sold-out.txt`, `passo-07-vitrine-esgotado.png`

### Passo 8 — T2 recusado após 45 s; T3 confirma — **OK**
- **O que fiz:** esperei até t6 + 45 s (17:21:07Z), consultei T2 e a listagem, comprei T3 com 4000000000000001 e consultei T3 até confirmar.
- **Esperado:** T2 `declined`, E1 `availableSeats` 1, T3 `confirmed` em até 5 s.
- **Observado:** em t = 45 s, T2 `{"status":"declined","checkedIn":false}` e E1 `"availableSeats":1`. T3 deu `202 pending` e, na primeira consulta (t = 5 s), já estava `confirmed`.
- **Evidência:** `passo-08-t2-declined-e-t3.txt`

### Passo 9 — lotação 1 rejeitada; preço 150 e lotação 3 aceitos; painel — **OK**
- **O que fiz:** como A, na gestão de E1, mudei a lotação para 1 e salvei. Depois mudei o preço para 150,00 e a lotação para 3 e salvei. Comprei T4 pela API (4000000000000001), esperei confirmar e recarreguei o painel.
- **Esperado:** redução rejeitada; edição aceita; painel com Confirmados 3, Pendentes 0, Check-ins 0, Vagas 0, Receita R$ 350,00 e Estornados 0.
- **Observado:** a redução para 1 voltou com a mensagem "Lotação não pode ficar menor que as vagas ocupadas", e a lotação continuou 2. A edição para R$ 150,00 / 3 foi aceita, com Vagas disponíveis 1. T4 ficou `confirmed` em t = 4 s. O painel mostrou Confirmados 3, Pendentes 0, Check-ins 0, Vagas disponíveis 0, Receita R$ 350,00 e Estornados 0.
- **Evidência:** `passo-09-lotacao-1-rejeitada.png`, `passo-09-preco-150-lotacao-3-aceito.png`, `passo-09-compra-t4.txt`, `passo-09-painel-e1.png`

### Passo 10 — check-in em E1 — **OK**
- **O que fiz:** no campo "Código do ingresso" da gestão de E1, enviei C1, C1 de novo, C2 e `ZZZZZZZZ`, e depois recarreguei o painel.
- **Esperado:** `Entrada liberada`, `Ingresso já utilizado`, `Ingresso não confirmado`, `Ingresso inválido para este evento`; Check-ins 1.
- **Observado:** as quatro mensagens vieram exatamente nessa ordem. O painel mostrou Check-ins 1, com os demais números inalterados. Endereço copiado: `http://localhost:27070/organizador/eventos/evt_sktj4pad77yz`.
- **Evidência:** `passo-10-checkin-1-4KDHG6JR.png`, `passo-10-checkin-2-4KDHG6JR.png`, `passo-10-checkin-3-9U526TCX.png`, `passo-10-checkin-4-ZZZZZZZZ.png`, `passo-10-painel-checkins-1.png`

### Passo 11 — isolamento entre organizadores e acessos — **OK**
- **O que fiz:** entrei como organizador B e conferi "Meus eventos". Abri o endereço de E1. Criei e publiquei E2 (lotação 1, R$ 20,00), peguei o id na API e comprei pela API (C3). Depois entrei como participante da seed e abri o endereço de E1, saí e abri de novo deslogado. Por fim, entrei como A e fiz o check-in de C3 em E1.
- **Esperado:** B não vê E1 nem dados dele; participante e visitante também não; C3 em E1 dá `Ingresso inválido para este evento`.
- **Observado:**
  - A lista de B trouxe só "Fluxo … E2" (do outro processo), sem E1.
  - Como B, o endereço de E1 mostrou o título "Evento não encontrado — Catraca" e só "Evento não encontrado", sem nome, números nem ingressos.
  - E2 = `evt_uxhcexree42o` (`priceCents` 2000, `availableSeats` 1). A compra deu `202`, C3 = `M93FE2FU`.
  - Como participante, a página mostrou "Acesso restrito a organizadores", sem dados.
  - Deslogado, houve redirecionamento para `/entrar?next=…`, sem dados.
  - Como A, C3 deu "Ingresso inválido para este evento".
  - Nos três acessos, a busca por nome, local, R$ 350 ou C1 no texto da página deu 0 ocorrências.
- **Evidência:** `passo-11-lista-org-b.png`, `passo-11-org-b-url-e1.png`, `passo-11-e2-publicado.png`, `passo-11-e2-api.txt`, `passo-11-participante-url-e1.png`, `passo-11-deslogado-url-e1.png`, `passo-11-checkin-c3-em-e1.png`

### Passo 12 — E3, T5 (…0003), T6 (…0001), cancelar antes de 30 s — **OK**
- **O que fiz:** como A, criei e publiquei E3 (lotação 5, R$ 50,00), `evt_awepvyztexwk`, com `priceCents` 5000 e `availableSeats` 5 na API. Com a gestão de E3 aberta no navegador, comprei T5 (…0003) em t5 = 1796750562 (17:22:42Z) e, logo depois, T6 (…0001). Consultei T6 até confirmar e cliquei "Cancelar evento" na página aberta.
- **Esperado:** T6 confirmado e E3 cancelado antes de 30 s da compra de T5.
- **Observado:** T5 e T6 deram `202 pending`. T6 ficou `confirmed` em t = 4 s, e o cancelamento foi clicado em t = 5 s (17:22:47Z). A página passou a mostrar Status "cancelado".
- **Evidência:** `passo-12-e3-publicado.png`, `passo-12-e3-api.txt`, `passo-12-compras-t5-t6.txt`, `passo-12-e3-cancelado.png`

### Passo 13 — efeitos do cancelamento — **OK**
- **O que fiz:** logo após o cancelamento, consultei T5 e T6, a listagem da API e uma compra de E3 pela API. Também conferi a página de gestão e a vitrine.
- **Esperado:** E3 fora da vitrine e da API; compra com 404 `event_not_available`; em até 10 s, T6 `refunded` e T5 `cancelled`; gestão sem edição.
- **Observado:** na primeira consulta (t = 7 s após o cancelamento), T6 estava `refunded` e T5 `cancelled`. A listagem não continha E3 (grep 0), e a compra deu `HTTP 404 {"error":"event_not_available"}`. A gestão de E3 não tem mais o formulário "Editar evento" nem os botões Publicar/Cancelar e mostra "Este evento foi cancelado e não pode mais ser editado nem publicado." A vitrine não contém E3.
- **Evidência:** `passo-13-pos-cancelamento.txt`, `passo-13-gestao-e3-sem-edicao.png`, `passo-13-vitrine-sem-e3.png`

### Passo 14 — T5 continua cancelado; check-in e painel de E3 — **OK**
- **O que fiz:** esperei até t5 + 45 s (17:23:27Z) e consultei T5. Na gestão de E3 (o campo de check-in continua disponível), enviei C6 e conferi o painel.
- **Esperado:** T5 `cancelled`; C6 → `Evento cancelado`; painel 0/0/0/0/R$ 0,00/1.
- **Observado:** em t = 45 s, T5 `{"status":"cancelled"}`: a resposta tardia do gateway (30 a 40 s) não mudou o status. C6 deu "Evento cancelado". O painel mostrou Confirmados 0, Pendentes 0, Check-ins 0, Vagas disponíveis 0, Receita R$ 0,00 e Estornados 1.
- **Evidência:** `passo-14-t5-apos-45s.txt`, `passo-14-checkin-c6-e3.png`, `passo-14-painel-e3.png`

## Resumo

| Passo | Veredito |
|---|---|
| 2 | OK |
| 3 | OK |
| 4 | OK |
| 5 | OK (ressalva de medição: primeira recarga possível em 6 s, já confirmado) |
| 6 | OK |
| 7 | OK |
| 8 | OK |
| 9 | OK |
| 10 | OK |
| 11 | OK |
| 12 | OK |
| 13 | OK |
| 14 | OK |

**13 de 13 passos OK.**

Nenhuma falha de produto encontrada nos passos 2 a 14. O único erro no console do navegador foi o 422 esperado da criação com data passada (passo 3).
