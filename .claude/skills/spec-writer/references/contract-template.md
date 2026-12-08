# Formato do contrato (`docs/Fxx-<slug>/contract.md`)

O contrato descreve só o que se observa na borda da feature. É lido por quem implementa (lista do que
precisa funcionar) e por quem avalia (lista do que vai ser exercitado). Seções obrigatórias, nesta ordem;
superfície sem itens é omitida.

```markdown
# Contrato: Fxx <nome da feature>

> Não se edita depois de avaliado. Mudou o comportamento prometido: nova versão do contrato e nova avaliação.

## Pré-requisitos
- **Serviços:** `npm run up` (usar o endereço impresso como `$WEB` e `$API`).
- **Estado:** contas da seed (README, Credenciais); eventos criados com
  `npm run fixture -- event --organizer org.a@catraca.test --capacity 2 --price-cents 10000 --status published`
  ou pela UI (descrever o passo).
- **Configuração:** `$KEY` = chave de parceiro da seed; atrasos padrão do gateway (sem `GATEWAY_DELAY_SCALE`).
- **Ferramentas:** `curl`; `jq` (opcional); `playwright-cli` para screenshot (opcional: na falta dele,
  `curl` com cookie jar e trecho do HTML).

## Gates
- `npm run gates` — código 0, com a contagem de testes na saída.
- <gates específicos, ex.: `npm run gates -- --only concurrency`>

## Mapa de cobertura
| Critério (ID do PRD + texto) | Itens |
|---|---|
| AC-Fxx-01 <texto do critério> (Rnn) | `API-XXX-01`, `E2E-XXX-01` |
| CX-nn <texto do critério> (Rnn) | `E2E-XXX-02` |

## Ambiente
**Modo de verificação:** comandos no host e saída capturada. (só F01)

## API HTTP
**Modo de verificação:** `curl -si` contra `$API`, comparando status e corpo.

#### `API-BUY-05` — sem vaga responde sold_out
- dado: evento publicado com lotação 1 (`npm run fixture -- event --capacity 1 --price-cents 1000 --status published`)
  e uma compra já feita com cartão final 0003
- quando: `POST $API/api/partner/events/$EVT/purchases` com `X-Api-Key: $KEY` e corpo válido (cartão final 0001)
- então:
  - status HTTP `409`
  - corpo exatamente `{"error":"sold_out"}`
  - `GET $API/api/partner/events` mostra o evento com `availableSeats` 0
- evidência esperada: saída do `curl -si`
- regras: R07

## Worker
**Modo de verificação:** consultas periódicas à API com limite de tempo.

## UI
**Modo de verificação:** navegador (`playwright-cli`) com screenshot, ou `curl` com cookie jar e o trecho
do HTML que contém o texto esperado.

## E2E
**Modo de verificação:** cenário com mais de uma superfície (UI + API + painel), na ordem descrita.
```

## Regras dos itens

- Cabeçalho exatamente `` #### `ID` — rótulo ``; o ID é único no contrato e estável entre versões.
- Prefixos: `ENV-`, `CLI-`, `API-`, `WRK-`, `UI-`, `E2E-`, `GATE-`.
- `quando` é uma ação só. Cenários com várias ações vão para `E2E-` com passos numerados no `quando`.
- `então` só com consequências verificáveis: status, corpo, texto no HTML, valor do painel, saída de comando.
- Tempo sempre com limite e frequência de consulta. Nunca "aguarde um pouco".
- Textos do brief literais, entre crases.
- Itens de isolamento (R13) dizem o que **não** pode aparecer (nome do evento, local, números, códigos) e
  onde procurar (HTML inteiro da resposta).
- Nada de porta fixa: `$WEB`, `$API`, `$KEY`, `$EVT` e afins são definidos nos pré-requisitos ou no `dado`.
