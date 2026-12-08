# Contrato: F03 Motor de vendas e API de parceiros

> Não se edita depois de avaliado. Mudou o comportamento prometido: nova versão do contrato e nova avaliação.

## Pré-requisitos
- **Sessão de shell (cada chamada de Bash começa em shell novo):** no início da avaliação,
  `W=$(mktemp -d)` (fora do repositório) e um arquivo `"$W/env.sh"` com `export RAIZ=<raiz do repositório>
  EV=<pasta de evidências> TMPD="$W"` e a função `psql_q() { docker compose exec -T db psql -U catraca -d
  catraca -tA -c "$1"; }`. **Todo item e toda chamada começam com** `. <caminho literal>/env.sh && cd "$RAIZ"`
  (ou `cd "$CL"` no item de clone). Valores descobertos durante a avaliação (`WEB`, `API`, `PROJECT`, `KEY`,
  ids de evento e ingresso, `T_*`) são acrescentados ao `env.sh` com `export`. Variáveis que só valem para um
  clone vão num arquivo próprio (`"$W/env-<item>.sh"`), nunca no `env.sh` geral.
- **Funções de apoio** (POSIX `sh`, Linux e macOS), acrescentadas uma vez ao `env.sh`:
```sh
cat >> "$W/env.sh" <<'EOF'
jget() { node -pe 'String(JSON.parse(require("fs").readFileSync(0,"utf8"))[process.argv[1]])' "$1"; }
fx_event() { npm run -s fixture -- event "$@" | tail -n 1 | jget id; }
post_raw() { rm -f "$TMPD/r.json"; c=$(curl -s --max-time 10 -o "$TMPD/r.json" -w '%{http_code}' -X POST "$API/api/partner/events/$1/purchases" -H "X-Api-Key: $KEY" -H "Content-Type: ${3:-application/json}" --data-binary "$2"); if [ -s "$TMPD/r.json" ]; then echo "$c $(cat "$TMPD/r.json")"; else echo "$c"; fi; }
buy() { post_raw "$1" "{\"buyerEmail\":\"$2\",\"cardNumber\":\"$3\"}"; }
tkt() { curl -s --max-time 10 -H "X-Api-Key: $KEY" "$API/api/partner/tickets/$1"; }
tkt_status() { tkt "$1" | jget status; }
seats() { curl -s --max-time 10 -H "X-Api-Key: $KEY" "$API/api/partner/events" | node -pe 'const a=JSON.parse(require("fs").readFileSync(0,"utf8")); const e=a.find(x=>x.id===process.argv[1]); e ? String(e.availableSeats) : "ausente"' "$1"; }
el() { echo $(( $(date +%s) - T_REF )); }
ate() { while [ "$(el)" -lt "$1" ]; do sleep 1; done; }
wait_status() { while :; do s=$(tkt_status "$1"); e=$(el); if [ "$s" = "$2" ]; then echo "$1 status=$s t=${e}s"; return 0; fi; if [ "$e" -ge "$3" ]; then echo "$1 status=$s t=${e}s ESTOUROU"; return 1; fi; sleep 1; done; }
EOF
```
  `buy <evento> <email> <cartão>` imprime `<status HTTP> <corpo>` e deixa o corpo em `"$TMPD/r.json"`
  (`jget ticketId < "$TMPD/r.json"` extrai o id). `wait_status <ingresso> <status> <limite>` consulta
  `GET /api/partner/tickets/<id>` **a cada 1 s** até o status esperado ou até `<limite>` segundos contados de
  `T_REF` (`T_REF=$(date +%s)`, gravado imediatamente antes da compra de referência); imprime `t=<s>` e
  `ESTOUROU` se passou do limite. `ate <s>` dorme até `<s>` segundos depois de `T_REF`.
- **Serviços:** Docker com Compose v2; `npm run up` na raiz (limite 120 s). Das linhas impressas, acrescentar
  ao `env.sh`: `grep -E '^(WEB|API|PROJECT|KEY)=' <saída do up> | sed 's/^/export /' >> "$W/env.sh"`. Nunca
  supor porta. `$API` e `$WEB` são o mesmo endereço.
- **Estado:** conta `org.a@catraca.test` e chave de parceiro da seed (README, seção Credenciais). Cada item cria
  os próprios eventos com o fixture da F01 (`npm run -s fixture -- event …`, `cancel-event <id>`), nunca
  reaproveita evento de outro item (exceto `WRK-CANC-02`, continuação declarada de `WRK-CANC-01`). Cartões do
  brief: `4000000000000001` (aprovado, 2–5 s), `4000000000000002` (recusado, 2–5 s), `4000000000000003`
  (aprovado, 30–40 s), `4000000000000004` (recusado, 30–40 s), outro final (recusado, 2–5 s).
- **Configuração:** atrasos padrão do gateway (sem `GATEWAY_DELAY_SCALE` no ambiente do produto); nenhuma chave
  de pagamento.
- **Limites de tempo:** todo comando tem limite; passou = `REPROVADO`. Padrões quando o item não diz outro:
  `npm run up` 120 s (600 s em clone); `npm run down` 60 s; `npm run fixture` 30 s; `psql_q` 30 s; `curl`
  sempre com `--max-time 10`; `docker compose stop app` 60 s; `npm run gates -- --only concurrency` 600 s.
  Medição por relógio: `t0=$(date +%s)` antes e `echo "dur=$(( $(date +%s) - t0 ))s"` depois, na evidência.
- **Comandos longos** (`npm run gates`, `npm run up` em clone): em segundo plano com saída em arquivo e código no
  fim, como no contrato da F01:
  `nohup sh -c '<comando> > "$0" 2>&1; echo "exit=$?" >> "$0"' "$EV/<arquivo>.txt" >/dev/null 2>&1 &` e
  `echo "export T0_<NOME>=$(date +%s)" >> "$W/env.sh"`; consultas a cada 10 s (no máximo 8 min por chamada)
  até a linha `exit=` ou o limite contado de `T0_<NOME>`.
- **Ordem sugerida:** itens `API-*`, `WRK-GW-01` a `03`, `WRK-CANC-01` e `02`, `API-BURST-01`, `WRK-GW-04`,
  `WRK-INV-01`, `GATE-CONC-01` (sozinho, sem item com limite de tempo rodando ao mesmo tempo) e, por último,
  `E2E-LIMPO-01` (derruba o ambiente original).
- **Ferramentas:** `curl`, `awk`, `sort`, `uniq`, `seq`, `xargs`, Node ≥ 22 (para os `node -e`/`-pe`); `jq`
  opcional. Nada de `npm install` no host.

## Gates
- `npm run gates` — código 0, com a contagem de testes de cada suíte na saída.
- `npm run gates -- --only concurrency` — código 0, com a rajada em 20 rodadas (ver `GATE-CONC-01`).

## Mapa de cobertura
| Critério (ID do PRD + texto) | Itens |
|---|---|
| AC-F03-01 `GET /api/partner/events` lista só eventos publicados e não cancelados, com `id`, `name`, `startsAt`, `priceCents` e `availableSeats` (R02). | `API-LIST-01`, `API-LIST-02` |
| AC-F03-02 `POST …/purchases` válido responde `202` com `ticketId`, `code` e `status: "pending"` sem esperar o gateway (R06). | `API-BUY-01`, `API-BUY-02` |
| AC-F03-03 Compra pendente ocupa vaga: `availableSeats` cai na hora, e vagas disponíveis são lotação menos pendentes e confirmados (R05). | `API-BUY-02`, `API-LIST-01`, `WRK-INV-01` |
| AC-F03-04 Cartão final `0001` fica `confirmed` em até 5 s; final `0002` ou qualquer outro final fica `declined` em até 5 s (R08). | `WRK-GW-01`, `WRK-GW-02` |
| AC-F03-05 Cartões finais `0003` e `0004` continuam `pending` aos 29 s e estão `confirmed` e `declined`, respectivamente, aos 45 s; a recusa devolve a vaga (R05, R08). | `WRK-GW-03`, `WRK-GW-04` |
| AC-F03-06 Sem vaga, a compra responde `409 {"error":"sold_out"}` (R07). | `API-BUY-05`, `WRK-GW-02`, `WRK-GW-03` |
| AC-F03-07 Em duas rodadas, cada uma em evento novo com lotação 5, 30 compras simultâneas resultam em exatamente 5 respostas `202` e 25 `409`, e as vagas ocupadas nunca passam da lotação (R07). | `API-BURST-01`, `GATE-CONC-01`, `WRK-INV-01` |
| AC-F03-08 Cada ingresso tem código único; `GET /api/partner/tickets/{id}` devolve `ticketId`, `code`, `eventId`, `status`, `checkedIn`; inexistente responde `404 {"error":"ticket_not_found"}` (R09). | `API-TKT-01`, `API-TKT-02`, `API-BUY-01`, `API-BURST-01` |
| AC-F03-09 Sem `X-Api-Key` ou com chave inválida, as três rotas respondem `401 {"error":"unauthorized"}`; depois da chave, os erros da compra saem na ordem `422 invalid_request` → `404 event_not_available` → `409 sold_out`. | `API-AUTH-01`, `API-BUY-03`, `API-BUY-04`, `API-BUY-05` |
| AC-F03-10 Cancelado um evento, em até 10 s os confirmados estão `refunded` e os pendentes `cancelled`, o evento sai da listagem, novas compras respondem `404 event_not_available`, e a resposta do gateway que chega depois não muda nenhum status (R11). | `WRK-CANC-01`, `WRK-CANC-02`, `API-LIST-02`, `API-BUY-04` |
| CX-02 A partir de clone limpo e sem chave de pagamento, a chave de parceiro da seed autentica as três rotas e um evento publicado por fixture é listado e vendido. | `E2E-LIMPO-01` |
| Provê (PRD, F03): `purchaseTicket` — ingresso pendente com preço vigente e código (R03, R09) | `API-BUY-01`, `API-BUY-06` |
| Provê (PRD, F03): gateway simulado e worker de respostas, inclusive depois de reinício | `WRK-GW-01`, `WRK-GW-04` |
| Provê (PRD, F03): consulta de disponibilidade e contador `occupied` (I1, I2) | `API-BUY-02`, `WRK-INV-01` |

## API HTTP
**Modo de verificação:** `curl` contra `$API`, comparando status e corpo (corpo de erro comparado como texto
exato); estado conferido pelo banco com `psql_q`.

#### `API-AUTH-01` — sem chave, com chave errada ou vazia, as três rotas respondem 401
- dado: `EVT=$(fx_event --capacity 5 --price-cents 1000 --status published)`; `buy "$EVT" a@example.com 4000000000000001`
  → começa com `202`; `TKT=$(jget ticketId < "$TMPD/r.json")` (os dois gravados no `env.sh`)
- quando:
  ```sh
  for k in sem errada vazia; do
    case $k in sem) set --;; errada) set -- -H "X-Api-Key: chave-errada";; vazia) set -- -H "X-Api-Key;";; esac
    curl -s --max-time 10 -w ' %{http_code}\n' "$@" "$API/api/partner/events"
    curl -s --max-time 10 -w ' %{http_code}\n' "$@" "$API/api/partner/tickets/$TKT"
    curl -s --max-time 10 -w ' %{http_code}\n' "$@" -X POST "$API/api/partner/events/$EVT/purchases" \
      -H "Content-Type: application/json" -d '{"buyerEmail":"b@example.com","cardNumber":"4000000000000001"}'
  done
  ```
- então:
  - exatamente 9 linhas, todas `{"error":"unauthorized"} 401`
  - 401 vence o corpo inválido e o caminho inexistente: sem cabeçalho,
    `curl -s --max-time 10 -w ' %{http_code}' -X POST "$API/api/partner/events/$EVT/purchases" -H "Content-Type: application/json" -d '{'`
    → `{"error":"unauthorized"} 401`; `curl -s --max-time 10 -w ' %{http_code}' "$API/api/partner/nada"` →
    `{"error":"unauthorized"} 401`; com a chave da seed seguida de `x` (`-H "X-Api-Key: ${KEY}x"`) em
    `GET /api/partner/events` → `{"error":"unauthorized"} 401`
  - nenhuma compra sem chave foi gravada:
    `psql_q "select occupied, (select count(*) from tickets where event_id = '$EVT') from events where id = '$EVT'"` → `1|1`
  - controle positivo com `-H "X-Api-Key: $KEY"`: `GET /api/partner/events` → `200`; `GET /api/partner/tickets/$TKT`
    → `200`; com chave e caminho inexistente (`/api/partner/nada`) → status `404` (o corpo não é avaliado; sem
    chave, o mesmo caminho continua `401` como acima)
- evidência esperada: saída do laço e dos `curl` em `API-AUTH-01.txt`

#### `API-LIST-01` — listagem com o formato exato do brief e vagas de R05
- dado: `EVT=$(fx_event --capacity 2 --price-cents 10000 --status published --name "Jazz no Porão" --starts-at 2027-03-05T21:00:00-03:00)`;
  `EVZ=$(fx_event --capacity 3 --price-cents 2550 --status published --name "Fuso" --starts-at 2027-03-06T00:30:00+00:00)` (offset explícito, aceito pelo
  fixture: `parseIsoWithOffset` da F01)
- quando: `curl -si --max-time 10 -H "X-Api-Key: $KEY" "$API/api/partner/events" > "$TMPD/list.txt"` e o corpo
  em `"$TMPD/list.json"` (`curl -s` igual)
- então:
  - status `200`, `Content-Type` começando com `application/json`; o corpo é um array JSON
  - item do evento, serializado:
    `node -e 'const a=JSON.parse(require("fs").readFileSync(process.argv[1],"utf8"));console.log(JSON.stringify(a.find(e=>e.id===process.argv[2])))' "$TMPD/list.json" "$EVT"`
    → exatamente `{"id":"<EVT>","name":"Jazz no Porão","startsAt":"2027-03-05T21:00:00-03:00","priceCents":10000,"availableSeats":2}`
  - o mesmo para `EVZ` → `{"id":"<EVZ>","name":"Fuso","startsAt":"2027-03-05T21:30:00-03:00","priceCents":2550,"availableSeats":3}`
    (instante com offset `+00:00` convertido para `-03:00`)
  - todo item tem exatamente as chaves `id,name,startsAt,priceCents,availableSeats`, nessa ordem, `startsAt`
    terminando em `-03:00` e números inteiros; e, para as duas ids criadas neste item, `availableSeats` é igual a
    `capacity - occupied` no banco (outros eventos da lista não entram na comparação):
    ```sh
    psql_q "select id||' '||(capacity-occupied) from events where status='published' and id in ('$EVT','$EVZ')" > "$TMPD/pub.txt"
    node -e '
    const fs=require("fs"); const a=JSON.parse(fs.readFileSync(process.argv[1],"utf8"));
    const ids=[process.argv[3],process.argv[4]];
    const got=a.filter(e=>ids.includes(e.id)).map(e=>e.id+" "+e.availableSeats).sort().join("\n");
    const exp=fs.readFileSync(process.argv[2],"utf8").trim().split("\n").filter(Boolean).sort().join("\n");
    console.log(got===exp?"conjunto ok":"DIFERENTE\n"+got+"\n---\n"+exp);
    const bad=a.filter(e=>Object.keys(e).join(",")!=="id,name,startsAt,priceCents,availableSeats"||typeof e.id!=="string"||typeof e.name!=="string"||!/-03:00$/.test(e.startsAt)||!Number.isInteger(e.priceCents)||!Number.isInteger(e.availableSeats)||e.availableSeats<0);
    console.log(bad.length?"formato ruim: "+JSON.stringify(bad):"formato ok");' "$TMPD/list.json" "$TMPD/pub.txt" "$EVT" "$EVZ"
    ```
    → `conjunto ok` e `formato ok`
- evidência esperada: `list.txt`, `pub.txt` e saída dos `node -e`
- regras: R02, R05

#### `API-LIST-02` — rascunho e cancelado ficam fora; cancelar tira da listagem
- dado: `PUB=$(fx_event --capacity 2 --price-cents 1000 --status published)`;
  `DRAFT=$(fx_event --capacity 2 --price-cents 1000 --status draft)`;
  `CANC=$(fx_event --capacity 2 --price-cents 1000 --status cancelled)`;
  `PUB2=$(fx_event --capacity 2 --price-cents 1000 --status published)`; `seats "$PUB2"` → `2`
- quando: `npm run -s fixture -- cancel-event "$PUB2"` (30 s)
- então:
  - o fixture imprime `{"id":"<PUB2>","status":"cancelled","changed":true}`
  - `seats "$PUB"` → `2`; `seats "$DRAFT"` → `ausente`; `seats "$CANC"` → `ausente`; `seats "$PUB2"` → `ausente`
    (consulta feita logo depois do fixture, sem espera)
- evidência esperada: saídas do fixture e das consultas
- regras: R02, R11

#### `API-BUY-01` — compra válida responde 202 pendente sem esperar o gateway
- dado: `EVT=$(fx_event --capacity 3 --price-cents 10000 --status published)`
- quando:
  `curl -s --max-time 10 -o "$TMPD/b1.json" -w '%{http_code} time=%{time_total}\n' -X POST "$API/api/partner/events/$EVT/purchases" -H "X-Api-Key: $KEY" -H "Content-Type: application/json" -d '{"buyerEmail":"ana@example.com","cardNumber":"4000000000000003"}'`
  (cartão lento: a resposta do gateway só sai depois de 30 s)
- então:
  - status `202` e `time=` menor que `2` (segundos)
  - `node -e 'const o=JSON.parse(require("fs").readFileSync(process.argv[1],"utf8"));console.log(Object.keys(o).join(","),o.status,typeof o.ticketId==="string"&&o.ticketId.length>0,/^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{8}$/.test(o.code))' "$TMPD/b1.json"`
    → `ticketId,code,status pending true true` (`T` = `ticketId`, `C` = `code`)
  - `psql_q "select status, channel, user_id is null, buyer_email, price_cents, code from tickets where id = '$T'"`
    → `pending|partner|t|ana@example.com|10000|<C>`
  - `psql_q "select status, outcome, applied is null from gateway_requests where ticket_id = '$T'"` → `scheduled|approved|t`
  - o número do cartão não é gravado:
    `psql_q "select (select count(*) from tickets t where row_to_json(t)::text like '%4000000000000003%') + (select count(*) from gateway_requests g where row_to_json(g)::text like '%4000000000000003%')"` → `0`
- evidência esperada: corpo, status e tempo do `curl`, saída do `node -e` e das consultas
- regras: R06, R09

#### `API-BUY-02` — compra pendente ocupa vaga na hora
- dado: `EVT=$(fx_event --capacity 3 --price-cents 1000 --status published)`; `seats "$EVT"` → `3`
- quando: `buy "$EVT" p1@example.com 4000000000000003`, logo `seats "$EVT"`; depois
  `buy "$EVT" p2@example.com 4000000000000004`, logo `seats "$EVT"` (tudo na mesma chamada, em até 5 s)
- então:
  - as duas compras começam com `202` e o corpo traz `"status":"pending"`
  - `seats` → `2` depois da primeira e `1` depois da segunda
  - `tkt_status` dos dois ingressos → `pending` e `pending`
  - `psql_q "select occupied, (select count(*) from tickets t where t.event_id = e.id and t.status in ('pending','confirmed')) from events e where e.id = '$EVT'"` → `2|2`
- evidência esperada: saídas de `buy`, `seats`, `tkt_status` e da consulta
- regras: R05, R06

#### `API-BUY-03` — corpo inválido responde 422 e não cria ingresso
- dado: `EVT=$(fx_event --capacity 1 --price-cents 1000 --status published)` (casos que reprovam) e
  `EVI=$(fx_event --capacity 3 --price-cents 1000 --status published)` (casos informativos)
- quando: cada um, isolado (`post_raw "<evento>" '<corpo>' [tipo]`), em `$EVT`:
  1. `'{"cardNumber":"4000000000000001"}'` (sem `buyerEmail`)
  2. `'{"buyerEmail":"ana@example.com"}'` (sem `cardNumber`)
  3. `'{}'`
  4. `'{"buyerEmail":"ana","cardNumber":"4000000000000001"}'`
  5. `'{"buyerEmail":"ana@example.com","cardNumber":"123"}'`
  6. `'{"buyerEmail":"ana@example.com","cardNumber":"400000000000001"}'` (15 dígitos)
  7. `'{"buyerEmail":"ana@example.com","cardNumber":"40000000000000011"}'` (17 dígitos)
  8. `'{"buyerEmail":"ana@example.com","cardNumber":"400000000000000a"}'`
  9. `'{"buyerEmail":'` (JSON malformado)
  10. `''` (corpo vazio com `Content-Type: application/json`)
  11. `'[]'`

  e, só para registro, em `$EVI`:
  - I1. `'{"buyerEmail":"ana@example.com","cardNumber":"4000 0000 0000 0001"}'` (cartão com espaços)
  - I2. `'{"buyerEmail":"ana@example.com","cardNumber":4000000000000001}'` (número JSON, não string)
  - I3. `'{"buyerEmail":"ana@example.com","cardNumber":"4000000000000001"}' text/plain` (tipo de conteúdo não JSON)
- então:
  - as 11 saídas dos casos 1 a 11 são exatamente `422 {"error":"invalid_request"}`
  - `psql_q "select occupied, (select count(*) from tickets where event_id = '$EVT') from events where id = '$EVT'"` → `0|0`
  - controle: `buy "$EVT" ana@example.com 4000000000000001` → começa com `202`
  - informativos (não reprovam o item): I1, I2 e I3 registrados com status e corpo; a spec prevê `422` para os
    três, e o avaliador anota a divergência, se houver, como observação
- evidência esperada: as 11 saídas numeradas, as 3 informativas, a consulta e o controle

#### `API-BUY-04` — evento inexistente, rascunho ou cancelado responde 404; 422 vem antes
- dado: `DRAFT=$(fx_event --capacity 2 --price-cents 1000 --status draft)`;
  `CANC=$(fx_event --capacity 2 --price-cents 1000 --status cancelled)`;
  `PUBC=$(fx_event --capacity 2 --price-cents 1000 --status published)` seguido de
  `npm run -s fixture -- cancel-event "$PUBC"` (`"changed":true`)
- quando: `buy <id> x@example.com 4000000000000001` para cada id: `evt_aaaaaaaaaaaa`, `nao-existe`, `$DRAFT`,
  `$CANC`, `$PUBC`
- então:
  - as cinco saídas são exatamente `404 {"error":"event_not_available"}`
  - 422 vence 404: `buy evt_aaaaaaaaaaaa x@example.com 123` e `buy "$DRAFT" x@example.com 123` →
    `422 {"error":"invalid_request"}`
  - `psql_q "select count(*) from tickets where event_id in ('$DRAFT','$CANC','$PUBC')"` → `0`
- evidência esperada: as sete saídas e a consulta
- regras: R02, R11

#### `API-BUY-05` — sem vaga responde sold_out; 422 e 404 vêm antes do 409
- dado: `EVT=$(fx_event --capacity 1 --price-cents 1000 --status published)`;
  `buy "$EVT" lento@example.com 4000000000000003` → começa com `202`
- quando: `buy "$EVT" ana@example.com 4000000000000001` (antes de 30 s da compra do `dado`)
- então:
  - saída exatamente `409 {"error":"sold_out"}`
  - `seats "$EVT"` → `0`
  - `psql_q "select occupied, capacity, (select count(*) from tickets where event_id = '$EVT') from events where id = '$EVT'"` → `1|1|1`
  - 422 vence 409: `buy "$EVT" ana@example.com 123` → `422 {"error":"invalid_request"}`
  - 404 vence 409: `npm run -s fixture -- cancel-event "$EVT"` (`"changed":true`) e
    `buy "$EVT" ana@example.com 4000000000000001` → `404 {"error":"event_not_available"}`
- evidência esperada: saídas de `buy`, `seats`, fixture e consulta
- regras: R07

#### `API-BUY-06` — o ingresso guarda o preço vigente na compra
- dado: `EVT=$(fx_event --capacity 3 --price-cents 10000 --status published)`;
  `buy "$EVT" a1@example.com 4000000000000001` → `202` (`T1`)
- quando: `psql_q "update events set price_cents = 15000, updated_at = now() where id = '$EVT'"` (simula a
  mudança de preço que a F04 fará pela página de gestão) e `buy "$EVT" a2@example.com 4000000000000001` (`T2`)
- então:
  - a segunda compra começa com `202`
  - `psql_q "select price_cents from tickets where id in ('$T1','$T2') order by created_at"` → `10000` e `15000`
  - na listagem, o item de `EVT` tem `priceCents` `15000` e `availableSeats` `1`
- evidência esperada: saídas das compras, da consulta e da listagem
- regras: R03

#### `API-TKT-01` — consulta do ingresso com o formato exato, de qualquer canal; códigos únicos
- dado: `EVT=$(fx_event --capacity 5 --price-cents 1000 --status published)`; `T_REF=$(date +%s)`;
  `buy "$EVT" c@example.com 4000000000000001` → `202` (`T` = `ticketId`, `C` = `code`)
- quando: `curl -si --max-time 10 -H "X-Api-Key: $KEY" "$API/api/partner/tickets/$T"` (logo depois da compra)
- então:
  - status `200`, `Content-Type` começando com `application/json`, corpo exatamente
    `{"ticketId":"<T>","code":"<C>","eventId":"<EVT>","status":"pending","checkedIn":false}`
  - `wait_status "$T" confirmed 5` → sem `ESTOUROU`; depois `tkt "$T"` → exatamente
    `{"ticketId":"<T>","code":"<C>","eventId":"<EVT>","status":"confirmed","checkedIn":false}`
  - `checkedIn` reflete o check-in (gravado aqui pelo banco, como a F06 fará):
    `psql_q "update tickets set checked_in_at = now() where id = '$T'"` e `tkt "$T"` → corpo com
    `"status":"confirmed","checkedIn":true`
  - ingresso de outro canal (gravado pelo banco, como a vitrine da F05 fará), em evento cancelado:
    `CANC=$(fx_event --capacity 2 --price-cents 1000 --status cancelled)`;
    `psql_q "insert into tickets (id, event_id, code, status, channel, user_id, price_cents, created_at, updated_at) select 'tkt_webwebwebweb', '$CANC', 'WEBWEB22', 'refunded', 'web', id, 1000, now(), now() from users where email = 'participante@catraca.test'"`;
    `tkt tkt_webwebwebweb` → exatamente
    `{"ticketId":"tkt_webwebwebweb","code":"WEBWEB22","eventId":"<CANC>","status":"refunded","checkedIn":false}`
  - códigos únicos e no alfabeto de R09:
    `psql_q "select count(*) - count(distinct code), count(*) filter (where code !~ '^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{8}$') from tickets"` → `0|0`
- evidência esperada: saídas do `curl -si`, de `wait_status`, de `tkt` e das consultas
- regras: R09

#### `API-TKT-02` — ingresso inexistente responde ticket_not_found
- dado: `EVT=$(fx_event --capacity 1 --price-cents 1000 --status published)`
- quando: `curl -s --max-time 10 -w ' %{http_code}\n' -H "X-Api-Key: $KEY" "$API/api/partner/tickets/<id>"` para
  `tkt_aaaaaaaaaaaa`, `xyz` e `$EVT`
- então:
  - as três saídas são exatamente `{"error":"ticket_not_found"} 404`
- evidência esperada: as três saídas
- regras: R09

## Worker
**Modo de verificação:** compras pela API e consultas periódicas (`wait_status`, a cada 1 s) com limite
contado da compra de referência (`T_REF`); tempos do gateway conferidos pelo banco.

#### `WRK-GW-01` — 0001 confirma e 0002 ou outro final recusam em até 5 s
- dado: `EVT=$(fx_event --capacity 5 --price-cents 1000 --status published)`
- quando: `T_REF=$(date +%s)`; em sequência, `buy "$EVT" g1@example.com 4000000000000001` (`T1`),
  `buy … 4000000000000002` (`T2`), `buy … 4000000000009999` (`T3`), `buy … 4000000000000005` (`T4`)
- então:
  - as quatro compras começam com `202`; logo em seguida, `tkt_status` de cada uma → `pending`
  - `wait_status "$T1" confirmed 5`, `wait_status "$T2" declined 5`, `wait_status "$T3" declined 5`,
    `wait_status "$T4" declined 5` → nenhum `ESTOUROU`
  - `seats "$EVT"` → `4`; `psql_q "select occupied from events where id = '$EVT'"` → `1`
  - tempos do gateway (relógio do banco):
    `psql_q "select g.outcome, g.status, g.applied, extract(epoch from g.respond_at - g.created_at) between 2 and 5, extract(epoch from g.delivered_at - g.created_at) <= 5 from gateway_requests g join tickets t on t.id = g.ticket_id where t.event_id = '$EVT' order by g.id"`
    → `approved|delivered|t|t|t` seguido de três `declined|delivered|t|t|t`
- evidência esperada: saídas de `buy`, `tkt_status`, `wait_status`, `seats` e das consultas
- regras: R08

#### `WRK-GW-02` — a recusa devolve a vaga
- dado: `EVT=$(fx_event --capacity 1 --price-cents 1000 --status published)`
- quando: `T_REF=$(date +%s)`; `buy "$EVT" r1@example.com 4000000000000002` (`T1`)
- então:
  - a compra começa com `202`; logo depois, `seats "$EVT"` → `0` e `buy "$EVT" r2@example.com 4000000000000001`
    → `409 {"error":"sold_out"}`
  - `wait_status "$T1" declined 5` → sem `ESTOUROU`; logo depois, `seats "$EVT"` → `1`
  - `T_REF=$(date +%s)`; `buy "$EVT" r3@example.com 4000000000000001` (`T2`) → `202`; `seats "$EVT"` → `0`;
    `wait_status "$T2" confirmed 5` → sem `ESTOUROU`
  - `psql_q "select occupied from events where id = '$EVT'"` → `1`;
    `psql_q "select status, count(*) from tickets where event_id = '$EVT' group by status order by status"` →
    `confirmed|1` e `declined|1`
- evidência esperada: saídas em ordem, com os `t=` de `wait_status`
- regras: R05, R07, R08

#### `WRK-GW-03` — cartões lentos: pendentes aos 29 s, resolvidos aos 45 s
- dado: `EVT=$(fx_event --capacity 2 --price-cents 1000 --status published)`
- quando: `T_REF=$(date +%s)`; `buy "$EVT" s1@example.com 4000000000000003` (`T1`) e
  `buy "$EVT" s2@example.com 4000000000000004` (`T2`), depois esperar na mesma chamada (≈ 46 s no total)
- então:
  - as duas compras começam com `202`; `seats "$EVT"` → `0`
  - `ate 29`: `tkt_status` → `pending` para `T1` e `T2`; `seats "$EVT"` → `0`;
    `buy "$EVT" s3@example.com 4000000000000001` → `409 {"error":"sold_out"}`; `el` impresso < 30
  - `ate 45`: `tkt_status "$T1"` → `confirmed`; `tkt_status "$T2"` → `declined`; `seats "$EVT"` → `1`
  - `psql_q "select g.outcome, extract(epoch from g.respond_at - g.created_at) between 30 and 40 from gateway_requests g join tickets t on t.id = g.ticket_id where t.event_id = '$EVT' order by g.id"`
    → `approved|t` e `declined|t`
- evidência esperada: saídas com o `el` de cada consulta (aos 29 s e aos 45 s) e a consulta ao banco
- regras: R05, R07, R08

#### `WRK-GW-04` — respostas vencidas com o app parado são entregues quando ele volta
- dado: `EVT=$(fx_event --capacity 3 --price-cents 1000 --status published)`
- quando: `T_REF=$(date +%s)`; `buy "$EVT" w1@example.com 4000000000000003` (`T1`),
  `buy … 4000000000000004` (`T2`), `buy … 4000000000000001` (`T3`), e logo em seguida
  `docker compose stop app` (60 s); `ate 45` (as respostas lentas vencem até 40 s pelo brief; aos 45 s todas já
  venceram, com o app parado); então `T_UP=$(date +%s)` e `npm run up` (120 s), saída em `$EV/WRK-GW-04-up.txt`, e `WEB`/`API` atualizados no `env.sh` a partir dela.
  **Não** usar `npm run down` (apaga o banco).
- então:
  - as três compras começam com `202`
  - com o app parado: `curl -s -o /dev/null --max-time 3 "$WEB/health"; echo "curl=$?"` → `curl=` diferente de
    `0`; depois de `ate 45` e antes do `up`,
    `psql_q "select count(*) from tickets where event_id = '$EVT' and status = 'pending' and id in ('$T1','$T2')"` → `2`
  - `npm run up` termina com código 0; `T_REF=$(date +%s)` logo depois dele; `wait_status "$T1" confirmed 10`,
    `wait_status "$T2" declined 10`, `wait_status "$T3" confirmed 10` → nenhum `ESTOUROU`
  - `seats "$EVT"` → `1`
  - `psql_q "select count(*) filter (where status = 'delivered' and applied), count(*) filter (where delivered_at > respond_at and delivered_at >= to_timestamp($T_UP)) from gateway_requests g where g.ticket_id in ('$T1','$T2')"`
    → `2|2` (os dois lentos entregues depois do vencimento e só depois de o app voltar; `T_UP` é o relógio do host
    no início do `up`; a entrega só acontece segundos depois, quando o app volta a responder)
- evidência esperada: saídas das compras, do `stop`, do `curl`, das consultas, do `up` e de `wait_status`
- regras: R08

#### `WRK-CANC-01` — cancelamento: confirmados estornados, pendentes cancelados, evento fora, compra 404
- dado: `E3=$(fx_event --capacity 5 --price-cents 5000 --status published)`; `T_REF=$(date +%s)` gravado também
  como `T_T5` no `env.sh`; `buy "$E3" t5@example.com 4000000000000003` (`T5`), logo depois
  `buy "$E3" t6@example.com 4000000000000001` (`T6`) e `buy "$E3" t7@example.com 4000000000000004` (`T7`)
  (ids gravados no `env.sh`); `wait_status "$T6" confirmed 5` → sem `ESTOUROU`; `el` < 25
- quando: `T_REF=$(date +%s)` imediatamente antes de `npm run -s fixture -- cancel-event "$E3"` (30 s), antes de
  completar 30 s da compra de `T5` (os 10 s de R11 contam a partir desse `T_REF`)
- então:
  - o fixture imprime `{"id":"<E3>","status":"cancelled","changed":true}`
  - em até 10 s, consultando a cada 1 s: `wait_status "$T6" refunded 10`, `wait_status "$T5" cancelled 10`,
    `wait_status "$T7" cancelled 10` → nenhum `ESTOUROU`
  - `seats "$E3"` → `ausente`
  - `buy "$E3" t8@example.com 4000000000000001` → `404 {"error":"event_not_available"}`
  - `psql_q "select status, occupied from events where id = '$E3'"` → `cancelled|0`
- evidência esperada: saídas das compras, do fixture, de `wait_status`, `seats`, `buy` e da consulta
- regras: R11

#### `WRK-CANC-02` — resposta do gateway que chega depois do cancelamento não muda nada
- dado: estado deixado por `WRK-CANC-01` (rodar logo em seguida); `T_REF=$T_T5`
- quando: `ate 45` (45 s depois da compra de `T5`; as respostas lentas de `T5`, aprovação, e `T7`, recusa,
  já chegaram)
- então:
  - `tkt_status` → `T5` `cancelled`, `T7` `cancelled`, `T6` `refunded`
  - `psql_q "select t.id, g.status, g.applied from gateway_requests g join tickets t on t.id = g.ticket_id where t.event_id = '$E3' order by t.id"`
    → `T5` e `T7` com `delivered|f`; `T6` com `delivered|t`
  - `psql_q "select occupied from events where id = '$E3'"` → `0` (a recusa tardia não devolveu vaga)
  - `seats "$E3"` → `ausente`; `buy "$E3" t9@example.com 4000000000000001` → `404 {"error":"event_not_available"}`
  - `npm run -s fixture -- cancel-event "$E3"` → `"changed":false`, status `cancelled`
- evidência esperada: saídas com o `el` da consulta e as consultas ao banco
- regras: R11

#### `WRK-INV-01` — invariantes de lotação valem no banco depois de todos os itens
- dado: todos os itens anteriores executados (exceto `E2E-LIMPO-01`); ambiente de pé
- quando: as cinco consultas abaixo
- então:
  - I1 (ocupadas = pendentes + confirmados; cancelado = 0):
    `psql_q "select count(*) from events e where e.occupied <> case when e.status = 'cancelled' then 0 else (select count(*) from tickets t where t.event_id = e.id and t.status in ('pending','confirmed')) end"` → `0`
  - I2: `psql_q "select count(*) from events where occupied < 0 or occupied > capacity"` → `0`
  - `psql_q "select count(*) from tickets t join events e on e.id = t.event_id where e.status = 'cancelled' and t.status in ('pending','confirmed')"` → `0`
  - toda compra da API tem pedido ao gateway:
    `psql_q "select count(*) from tickets t left join gateway_requests g on g.ticket_id = t.id where t.channel = 'partner' and g.id is null"` → `0`
  - worker em dia: `psql_q "select count(*) from gateway_requests where status = 'scheduled' and respond_at < now() - interval '5 seconds'"` → `0`
- evidência esperada: saída das cinco consultas
- regras: R05, R07, R08

## Concorrência
**Modo de verificação:** comando literal do passo 15 do enunciado contra o produto de pé e gate de
concorrência; resultado conferido pela API e pelo banco.

#### `API-BURST-01` — 30 compras simultâneas em lotação 5: 5×202 e 25×409, em eventos novos
- origem do comando: passo 15 do "Fluxo do avaliador" do enunciado do desafio, copiado literalmente (o texto
  abaixo não é alterado nas rodadas de `E4` e `E5`; `E5` é repetido com `E4="$E5"` no ambiente, sem mudar o texto)
- dado: `E4=$(fx_event --capacity 5 --price-cents 1000 --status published)`,
  `E5=$(fx_event --capacity 5 --price-cents 1000 --status published)` e, para as rodadas extras,
  `R3`, `R4` e `R5` criados do mesmo jeito (todos exportados no `env.sh`); o comando literal e a variante das
  rodadas extras gravados em arquivo, sem recuo:
```sh
cat > "$TMPD/burst-literal.sh" <<'EOF'
seq 30 | xargs -P 30 -I{} curl -s -o /dev/null -w "%{http_code}\n" \
  -X POST "$API/api/partner/events/$E4/purchases" \
  -H "X-Api-Key: $KEY" -H "Content-Type: application/json" \
  -d '{"buyerEmail":"carga{}@example.com","cardNumber":"4000000000000001"}' | sort | uniq -c
EOF
sed 's/curl -s -o/curl -s --max-time 10 -o/' "$TMPD/burst-literal.sh" > "$TMPD/burst-extra.sh"
```
- quando: uma rodada por vez, cada uma em segundo plano com marca de início e espera limitada (60 s por rodada):
```sh
# rodada E4 (literal)
nohup sh -c 'sh "$1" > "$0" 2>&1; echo "exit=$?" >> "$0"' "$EV/API-BURST-01-E4.txt" "$TMPD/burst-literal.sh" >/dev/null 2>&1 &
echo "export T0_BURST_E4=$(date +%s)" >> "$W/env.sh"; . "$W/env.sh"
while ! grep -q '^exit=' "$EV/API-BURST-01-E4.txt" 2>/dev/null; do
  [ $(( $(date +%s) - T0_BURST_E4 )) -ge 60 ] && { echo "ESTOUROU"; break; }; sleep 2
done
```
  depois, do mesmo jeito: `E4="$E5"` com `burst-literal.sh` → `$EV/API-BURST-01-E5.txt` (`T0_BURST_E5`); e
  `E4="$R3"`, `E4="$R4"`, `E4="$R5"` com `burst-extra.sh` → `$EV/API-BURST-01-R3.txt`, `-R4.txt`, `-R5.txt`
  (`T0_BURST_R3` … `T0_BURST_R5`)
- então:
  - nenhuma rodada imprime `ESTOUROU`; cada arquivo termina com `exit=0`
  - para cada um dos cinco arquivos, `grep -v '^exit=' <arquivo> | awk '{print $1, $2}'` → exatamente duas linhas,
    `5 202` e `25 409` (o `awk` descarta os espaços à esquerda do `uniq -c`, que variam entre Linux e macOS);
    qualquer rodada diferente reprova o item
  - para `E4` e `E5`, em até 10 s depois da rajada, consultando a cada 1 s: `seats` → `0` e
    `psql_q "select status||':'||count(*) from tickets where event_id = '<evento>' group by status"` →
    exatamente `confirmed:5`
  - `psql_q "select occupied, (select count(distinct code) from tickets where event_id = e.id) from events e where id in ('$E4','$E5','$R3','$R4','$R5')"`
    → cinco linhas `5|5`
- evidência esperada: os cinco arquivos `API-BURST-01-*.txt`, as saídas do `awk` e das consultas
- regras: R07, R09

#### `GATE-CONC-01` — gate de concorrência verde com a rajada HTTP em 20 rodadas e o teste misto
- dado: `git diff --quiet HEAD -- src tests && echo sem-alteracoes` → `sem-alteracoes`; nenhum outro item com
  limite de tempo em execução
- quando: `npm run gates -- --only concurrency`, em segundo plano, saída em `$EV/_gates-conc.txt` (limite 600 s)
- então:
  - `exit=0` dentro do limite; a saída contém `<== gate concurrency: ok`
  - contagem da suíte, como no contrato da F01:
    `awk '$0 ~ "^==> gate concurrency$"{f=1} f && /Tests +[0-9]+ passed/{print; exit}' "$EV/_gates-conc.txt"`
    imprime uma linha cujo número antes de `passed` é ≥ 21; `grep -E 'Tests .*failed' "$EV/_gates-conc.txt"` → nada
  - 20 rodadas de rajada (requisito fixado na spec: `tests/concurrency/burst.test.ts` com 20 testes, um por
    rodada): a linha do arquivo no resumo da suíte,
    `grep -E 'burst\.test\.ts.*\(([2-9][0-9]|[1-9][0-9]{2,}) tests?\)' "$EV/_gates-conc.txt"`, existe e mostra ≥ 20
  - o teste misto rodou: `grep -F 'mixed.test.ts' "$EV/_gates-conc.txt"` → ao menos uma linha
  - depois, `docker ps -a --filter label=com.docker.compose.project=$PROJECT-gates -q` → vazio
- evidência esperada: `_gates-conc.txt` e as saídas do `awk`, dos `grep` e do `docker ps`
- regras: R07

## E2E
**Modo de verificação:** clone limpo, comandos no host e chamadas à API, na ordem descrita.

#### `E2E-LIMPO-01` — clone limpo sem chave de pagamento: a chave da seed autentica, o fixture é listado e vendido
- dado: ambiente original derrubado (`npm run down` na raiz, 60 s); clone em `$W/limpo` pelo procedimento de
  clone da skill evaluator (o mesmo do contrato da F01: `git clone --quiet --branch <branch atual> "$RAIZ"
  "$W/limpo"`, cópia opcional do ajuste local); se o clone recebeu `.env`, gravar só
  `export COMPOSE_PROJECT_NAME=<original>-clone CATRACA_PORT=0` em `"$W/env-limpo.sh"` e apagar o arquivo
  (`rm -f "$W/limpo/.env"`); `export CL="$W/limpo"` no `env.sh`; cada chamada deste item faz
  `. "$W/env.sh" && . "$W/env-limpo.sh" 2>/dev/null; cd "$CL"`
- quando:
  1. `npm run up` em segundo plano, saída em `$EV/E2E-LIMPO-01-up.txt` (limite 600 s); `WEB`, `API` e `KEY`
     impressos gravados em `"$W/env-limpo.sh"`
  2. `EVT=$(fx_event --capacity 2 --price-cents 10000 --status published)` (no clone)
  3. `seats "$EVT"`; `T_REF=$(date +%s)`; `buy "$EVT" limpo@example.com 4000000000000001` (`T`)
  4. `wait_status "$T" confirmed 5`; `tkt "$T"`
  5. as três rotas com `-H "X-Api-Key: chave-errada"`
  6. `npm run down` no clone (60 s)
- então:
  - passo 1: `exit=0` dentro do limite; `test ! -e "$CL/.env" && echo sem-env` → `sem-env`; a linha `KEY=`
    impressa é `KEY=pk_catraca_demo_7f3a9c2e51d84b06` e esse valor aparece em `README.md` do clone
    (`grep -F -c "$KEY" README.md` ≥ 1)
  - passo 3: `seats` → `2`; a compra responde `202` com `"status":"pending"`; em seguida `seats "$EVT"` → `1`
  - passo 4: sem `ESTOUROU`; `tkt` → `{"ticketId":"<T>","code":"<code da compra>","eventId":"<EVT>","status":"confirmed","checkedIn":false}`
  - passo 5: as três respostas são `401` com corpo `{"error":"unauthorized"}`
  - passo 6: código 0
- evidência esperada: saída do `up`, das chamadas de cada passo e do `down` em `E2E-LIMPO-01.txt`
- regras: R02, R06, R08
