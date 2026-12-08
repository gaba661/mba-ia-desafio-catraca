# Contrato: F01 Fundação e harness

> Não se edita depois de avaliado. Mudou o comportamento prometido: nova versão do contrato e nova avaliação.

## Pré-requisitos
- **Serviços:** Docker com Compose v2 em execução; `npm run up` na raiz da cópia em teste. Das linhas
  impressas pelo `up`, definir `$WEB`, `$API`, `$PROJECT` e `$KEY`:
  `eval "$(grep -E '^(WEB|API|PROJECT|KEY)=' <saída do up>)"`. Nunca supor porta.
- **Banco:** consultas com `PSQL="docker compose exec -T db psql -U catraca -d catraca -tA -c"`, rodadas na
  raiz da cópia em teste (o projeto compose vem do `.env` dela, se existir).
- **Estado:** contas e chave da seed (README, seção Credenciais). Eventos criados com
  `npm run -s fixture -- event --organizer org.a@catraca.test --capacity 2 --price-cents 10000 --status published`
  (a última linha do stdout é um JSON; `jq -r .id` ou `node -pe` extraem o `id`).
- **Clone limpo** (itens `ENV-UP-01`, `ENV-NOKEY-01`): procedimento de clone da skill evaluator — `npm run down`
  no original; `git clone --branch <branch atual> <repositório> "$TMPD/clone"`; **ajuste local opcional:** se
  existirem na raiz do original `.env`, `docker-compose.override.yml` e `compose.gates.override.yaml`, copiá-los
  para o clone e, no `.env` do clone, trocar `COMPOSE_PROJECT_NAME` para `<valor original>-clone` e
  `CATRACA_PORT` para a porta original + 70; sem esses arquivos, usar os padrões do repositório.
- **Clone sem Docker** (item `ENV-ART-02`): `git clone --branch <branch atual> <repositório> "$TMPD/art"`,
  sem nenhum ajuste.
- **Configuração:** nenhuma variável de ambiente exigida; atrasos padrão do gateway.
- **Ferramentas:** `git`, `curl`, Node ≥ 22 (para os `node -e` de conferência); `jq` opcional. Nada de
  `npm install` no host.

## Gates
- `npm run gates` — código 0, com a contagem de testes de cada suíte na saída (ver `ENV-GATES-01`).
- `npm run gates -- --only unit` — código 0 (ver `ENV-GATES-02`).

## Mapa de cobertura
| Critério (ID do PRD + texto) | Itens |
|---|---|
| AC-F01-01 Em um clone limpo, `npm run up` deixa o produto respondendo no endereço impresso, com a seed carregada, sem nenhum outro passo. | `ENV-UP-01` |
| AC-F01-02 `npm run down` encerra tudo que a subida iniciou: nenhum container do projeto em `docker ps` e a porta do produto sem resposta. | `ENV-DOWN-01` |
| AC-F01-03 Depois de derrubar, `npm run up` sobe de novo sem erro; rodar a seed outra vez (`npm run seed`) não falha nem duplica contas. | `ENV-UP-02`, `ENV-SEED-01` |
| AC-F01-04 `npm run gates` termina com código 0 e executa testes automatizados (unitários, integração e concorrência). | `ENV-GATES-01`, `ENV-GATES-02`, `ENV-ART-01`, `ENV-ART-02` |
| AC-F01-05 A seed cria dois organizadores, um participante e uma chave de parceiro, com as credenciais do README. | `ENV-SEED-02`, `ENV-UP-01` |
| AC-F01-06 O produto sobe sem nenhuma chave de pagamento ou segredo externo. | `ENV-NOKEY-01` |
| AC-F01-07 `AGENTS.md` traz os comandos de subir, derrubar e gates e o mapa dos artefatos; `CLAUDE.md` aponta para ele. | `ENV-DOC-01` |
| Provê (PRD, F01): CLI de fixtures (`npm run fixture -- event …`, `cancel-event …`), consumida pelos contratos de F03 a F06 | `CLI-FIX-01`, `CLI-FIX-02`, `CLI-FIX-03` |
| Provê (PRD, F01): `check-artifacts` | `ENV-ART-01`, `ENV-ART-02` |

## Ambiente
**Modo de verificação:** comandos no host, com saída e código de saída capturados em arquivo.

#### `ENV-UP-01` — clone limpo sobe com um comando, com a seed carregada
- dado: nada do projeto de pé (`npm run down` no original); clone limpo em `$CL` conforme os pré-requisitos
  (com a cópia opcional do ajuste local); nenhum `npm install` no clone
- quando: `cd "$CL" && npm run up` (código de saída gravado)
- então:
  - código 0 em até 10 minutos (inclui a primeira build da imagem)
  - a saída contém uma linha `WEB=http://localhost:<porta>`, uma `API=` com o mesmo endereço, uma `PROJECT=`
    e a linha `KEY=pk_catraca_demo_7f3a9c2e51d84b06`; contém `org.a@catraca.test`, `org.b@catraca.test` e
    `participante@catraca.test`
  - `curl -si "$WEB/health"` → `200` e corpo `{"status":"ok"}`
  - `curl -si "$WEB/"` → `200`, `Content-Type` começando com `text/html`, cabeçalho `Cache-Control: no-store`
    e o texto `Catraca` no corpo
  - `$PSQL "select count(*) from users where email in ('org.a@catraca.test','org.b@catraca.test','participante@catraca.test')"` → `3`
  - `$PSQL "select count(*) from partner_keys"` → `1`
  - `test ! -e "$CL/node_modules"` verdadeiro (nenhuma instalação no host foi necessária)
  - ao terminar o item: `npm run down` no clone com código 0
- evidência esperada: saída do `up`, dos `curl -si` e das consultas em `ENV-UP-01.txt`

#### `ENV-UP-02` — sobe de novo depois de derrubar; subir duas vezes é inofensivo
- dado: no repositório em avaliação, `npm run up` (código 0) seguido de `npm run down` (código 0)
- quando: `npm run up`
- então:
  - código 0; a saída traz `WEB=`, `API=`, `PROJECT=` e `KEY=` (redefinir as variáveis com ela)
  - `curl -si "$WEB/health"` → `200` `{"status":"ok"}`
  - `$PSQL "select count(*) from users"` → `3` (banco novo, seed aplicada na subida)
  - em seguida, um segundo `npm run up` com o ambiente de pé termina com código 0 e imprime a mesma linha
    `WEB=`; `docker ps --filter label=com.docker.compose.project=$PROJECT --format '{{.Names}}' | wc -l` → `2`
    (um `db` e um `app`, sem duplicata)
- evidência esperada: saídas dos dois `up`, do `curl` e das consultas

#### `ENV-DOWN-01` — down encerra tudo e libera a porta
- dado: ambiente de pé por `npm run up` (com `$WEB` e `$PROJECT` da saída)
- quando: `npm run down`
- então:
  - código 0, com uma linha começando por `down ok`
  - `docker ps -a --filter label=com.docker.compose.project=$PROJECT -q` → vazio
  - `docker ps -a --filter label=com.docker.compose.project=$PROJECT-gates -q` → vazio
  - `docker volume ls --filter label=com.docker.compose.project=$PROJECT -q` → vazio
  - `docker network ls --filter label=com.docker.compose.project=$PROJECT -q` → vazio
  - `curl -s -o /dev/null --max-time 3 "$WEB/health"; echo $?` → diferente de `0` (sem resposta)
  - um segundo `npm run down` logo depois termina com código 0
- evidência esperada: saída do `down` e de cada consulta em `ENV-DOWN-01.txt`

#### `ENV-SEED-01` — seed repetida não falha, não duplica e restaura as contas
- dado: ambiente recém-subido (`npm run down` e `npm run up`); papel do organizador B alterado à mão:
  `$PSQL "update users set role='participant', name='x' where email='org.b@catraca.test'"`
- quando: `npm run seed` duas vezes seguidas (código de cada uma gravado)
- então:
  - as duas execuções terminam com código 0
  - `$PSQL "select count(*), count(distinct email) from users"` → `3|3`
  - `$PSQL "select count(*) from partner_keys"` → `1`
  - `$PSQL "select role, name from users where email='org.b@catraca.test'"` → `organizer|Organizador B`
- evidência esperada: saídas das duas seeds e das consultas

#### `ENV-SEED-02` — contas, papéis, senhas e chave do README
- dado: ambiente de pé por `npm run up`
- quando: `$PSQL "select email, role, name from users order by email"`
- então:
  - exatamente as três linhas `org.a@catraca.test|organizer|Organizador A`,
    `org.b@catraca.test|organizer|Organizador B`, `participante@catraca.test|participant|Participante`
  - nenhuma senha em texto puro:
    `$PSQL "select count(*) from users where password_hash like '%organizador%' or password_hash like '%participante%'"` → `0`
  - as senhas do README conferem com o hash gravado (formato `scrypt$<N>$<r>$<p>$<salt base64>$<hash base64>`):
    ```sh
    $PSQL "select email || ' ' || password_hash from users order by email" > "$TMPD/hashes.txt"
    node -e '
    const c=require("crypto"),fs=require("fs");
    const pw={"org.a@catraca.test":"organizador-a-123","org.b@catraca.test":"organizador-b-123","participante@catraca.test":"participante-123"};
    for (const l of fs.readFileSync(process.argv[1],"utf8").trim().split("\n")) {
      const [e,h]=l.split(" "); const [alg,N,r,p,s,k]=h.split("$"); const key=Buffer.from(k,"base64");
      const d=c.scryptSync(pw[e],Buffer.from(s,"base64"),key.length,{N:+N,r:+r,p:+p,maxmem:256*1024*1024});
      console.log(e, alg==="scrypt" && c.timingSafeEqual(d,key) ? "ok" : "FALHOU");
    }' "$TMPD/hashes.txt"
    ```
    → três linhas terminadas em `ok`
  - a chave da seed está gravada só como hash:
    `$PSQL "select key_hash from partner_keys"` → igual à saída de
    `node -e 'console.log(require("crypto").createHash("sha256").update("pk_catraca_demo_7f3a9c2e51d84b06").digest("hex"))'`
- evidência esperada: saída das consultas e do `node -e`

#### `ENV-GATES-01` — gates verdes com as três suítes de teste
- dado: `$PROJECT` conhecido (saída de um `npm run up` anterior); árvore do repositório limpa
- quando: `npm run gates > "$EV/_gates.txt" 2>&1; echo "exit=$?" >> "$EV/_gates.txt"`
- então:
  - `exit=0`, em até 15 minutos
  - a saída contém, nesta ordem, `<== gate artifacts: ok`, `<== gate lint: ok`, `<== gate typecheck: ok`,
    `<== gate unit: ok`, `<== gate integration: ok`, `<== gate concurrency: ok` e termina com uma linha
    começando por `gates: ok`
  - `grep -cE 'Tests +[0-9]+ passed' "$EV/_gates.txt"` → `3` (uma linha de resumo do vitest por suíte), cada
    uma com número ≥ 1, e nenhuma linha de resumo `Tests` com `failed`
  - depois do comando, `docker ps -a --filter label=com.docker.compose.project=$PROJECT-gates -q` → vazio
- evidência esperada: `_gates.txt` e a consulta ao `docker ps` em `ENV-GATES-01.txt`

#### `ENV-GATES-02` — `--only` roda só o gate pedido e recusa gate desconhecido
- dado: o mesmo de `ENV-GATES-01`
- quando: `npm run gates -- --only unit`
- então:
  - código 0; a saída contém `<== gate unit: ok` e exatamente uma linha `Tests +N passed`
  - a saída não contém `==> gate lint`, `==> gate integration`, `==> gate concurrency` nem `==> gate artifacts`
  - em seguida, `npm run gates -- --only artifacts` → código 0, contém `<== gate artifacts: ok`, e
    `docker ps -a --filter label=com.docker.compose.project=$PROJECT-gates -q` continua vazio
  - em seguida, `npm run gates -- --only foo` → código diferente de 0 e a saída cita `foo` e os gates válidos
    (`artifacts`, `lint`, `typecheck`, `unit`, `integration`, `concurrency`)
- evidência esperada: saída dos três comandos

#### `ENV-ART-01` — check-artifacts passa no repositório e o modo final aponta o que falta
- dado: repositório em avaliação, árvore limpa
- quando: `node scripts/check-artifacts.mjs; echo "exit=$?"`
- então:
  - `exit=0`, sem nenhuma linha começando por `FALHA`
  - em seguida, `node scripts/check-artifacts.mjs --final; echo "exit=$?"` → `exit=1`, com ao menos uma linha
    `FALHA` que cita `F02` (feature ainda não concluída)
- evidência esperada: saída dos dois comandos

#### `ENV-ART-02` — check-artifacts reprova mapa incompleto e commit com atribuição
- dado: clone sem Docker em `$TMPD/art` (pré-requisitos), com `git config user.email x@x.test` e
  `git config user.name x` no clone; no clone, a linha do mapa que começa com `| AC-F01-07` removida de
  `docs/F01-fundacao/contract.md`:
  `node -e 'const fs=require("fs"),f="docs/F01-fundacao/contract.md";fs.writeFileSync(f,fs.readFileSync(f,"utf8").split("\n").filter(l=>!l.startsWith("| AC-F01-07")).join("\n"))'`
- quando: no clone, `node scripts/check-artifacts.mjs; echo "exit=$?"`
- então:
  - `exit=1` e uma linha `FALHA` que cita `AC-F01-07`
  - em seguida, `git checkout -- docs/F01-fundacao/contract.md`,
    `git -c core.hooksPath=/dev/null commit --allow-empty -m "teste" -m "Co-Authored-By: X <x@x.test>"` e
    `node scripts/check-artifacts.mjs; echo "exit=$?"` → `exit=1` e uma linha `FALHA` sobre atribuição em
    commit (cita o hash do commit ou `Co-Authored-By`)
- evidência esperada: saída dos comandos em `ENV-ART-02.txt`

#### `ENV-NOKEY-01` — sobe sem `.env`, sem chave de pagamento nem segredo externo
- dado: clone limpo em `$CL` (pré-requisitos), sem nada dele de pé; se o clone recebeu `.env` pelo ajuste
  local, exportar no shell só as duas variáveis dele (`export COMPOSE_PROJECT_NAME=… CATRACA_PORT=…`, para não
  colidir com outras cópias) e apagar o arquivo: `rm -f "$CL/.env"`; nenhuma outra variável exportada
- quando: `cd "$CL" && npm run up`
- então:
  - código 0; `test ! -e "$CL/.env"` verdadeiro; `curl -si "$WEB/health"` → `200` `{"status":"ok"}`
  - `docker compose config > "$TMPD/cfg.yml" 2> "$TMPD/cfg.err"` → código 0, e `grep -c 'is not set' "$TMPD/cfg.err"` → `0`
  - `grep -inE 'stripe|pagseguro|mercadopago|payment|pagamento|secret|token|api_key|apikey' "$TMPD/cfg.yml"` → nenhuma linha
  - variáveis do serviço `app`:
    `docker compose config --format json | node -e 'const c=JSON.parse(require("fs").readFileSync(0,"utf8"));console.log(Object.keys(c.services.app.environment||{}).sort().join(","))'`
    → lista com nomes só dentre `DATABASE_URL`, `GATEWAY_DELAY_SCALE` e `WORKER_ENABLED`
  - a saída do `up` não contém `is not set`
  - ao terminar o item: `npm run down` no clone com código 0
- evidência esperada: saída do `up`, `cfg.err`, resultado dos `grep` e da lista de variáveis em `ENV-NOKEY-01.txt`

#### `ENV-DOC-01` — AGENTS.md com os comandos reais e o mapa; CLAUDE.md aponta para ele
- dado: repositório em avaliação
- quando: `cat AGENTS.md CLAUDE.md`
- então:
  - `CLAUDE.md` contém a linha `@AGENTS.md`
  - `AGENTS.md` contém `npm run up`, `npm run down` e `npm run gates`, e uma seção `## Mapa dos artefatos` que
    cita `docs/prd.md`, `docs/arquitetura.md`, `docs/state.json` e `docs/Fxx-<slug>/` com `spec.md`, `plan.md`
    e `contract.md`
  - `AGENTS.md` não contém `até ela ser concluída` (nota de comandos ainda inexistentes)
  - todo `npm run <nome>` citado em `AGENTS.md` existe no `package.json`:
    `node -e 'const fs=require("fs");const s=JSON.parse(fs.readFileSync("package.json","utf8")).scripts;const m=[...fs.readFileSync("AGENTS.md","utf8").matchAll(/npm run ([a-z][a-z:-]*)/g)].map(x=>x[1]);const f=m.filter(n=>!(n in s));console.log(f.length?"faltam: "+f.join(","):"ok")'` → `ok`
- evidência esperada: saída dos comandos

## CLI de fixtures
**Modo de verificação:** comandos no host com o ambiente de pé; estado conferido pelo banco (`$PSQL`).

#### `CLI-FIX-01` — fixture cria evento publicado e imprime o id
- dado: ambiente de pé por `npm run up`
- quando: `npm run -s fixture -- event --organizer org.a@catraca.test --capacity 2 --price-cents 10000 --status published`
- então:
  - código 0; a última linha do stdout é um JSON com `id` casando `^evt_[a-z2-7]{12}$`, `status`
    `"published"`, `capacity` `2`, `priceCents` `10000`, `organizerEmail` `"org.a@catraca.test"` e `startsAt`
    terminando em `-03:00` (guardar `id` em `$EVT`)
  - `$PSQL "select e.status, e.capacity, e.price_cents, e.occupied, u.email, e.starts_at > now(), e.published_at is not null from events e join users u on u.id = e.organizer_id where e.id = '$EVT'"`
    → `published|2|10000|0|org.a@catraca.test|t|t`
  - sem `--organizer`: `npm run -s fixture -- event --capacity 1 --price-cents 500 --status published` → código
    0 e JSON com `organizerEmail` `"org.a@catraca.test"`
- evidência esperada: saída do fixture e da consulta
- regras: R02 (só `published` é vendável; o fixture grava esse status)

#### `CLI-FIX-02` — rascunho, cancelado e cancel-event
- dado: ambiente de pé; `$PUB` = id de `npm run -s fixture -- event --capacity 3 --price-cents 2000 --status published`
- quando: `npm run -s fixture -- cancel-event "$PUB"`
- então:
  - código 0 e JSON `{"id":"<$PUB>","status":"cancelled","changed":true}`
  - `$PSQL "select status, occupied, cancelled_at is not null from events where id = '$PUB'"` → `cancelled|0|t`
  - repetir `cancel-event "$PUB"` → código 0 e `"changed":false`, status continua `cancelled`
  - `$DRAFT` = id de `npm run -s fixture -- event --organizer org.b@catraca.test --capacity 1 --price-cents 100 --status draft`
    → JSON com `status` `"draft"`; `$PSQL "select status, published_at is null from events where id = '$DRAFT'"` → `draft|t`;
    `cancel-event "$DRAFT"` → código 0, `"changed":false`, `$PSQL` continua `draft|t`
  - `npm run -s fixture -- event --capacity 2 --price-cents 100 --status cancelled` → JSON com `status`
    `"cancelled"`; no banco `status = cancelled`, `occupied = 0` e `cancelled_at` preenchido
  - `npm run -s fixture -- cancel-event evt_aaaaaaaaaaaa` → código diferente de 0 e `{"error":"event_not_found"}`
- evidência esperada: saída de cada comando e das consultas
- regras: R02, R11 (só evento publicado é cancelado; cancelamento é irreversível)

#### `CLI-FIX-03` — fixture recusa argumentos inválidos sem gravar nada
- dado: ambiente de pé; `$N0` = `$PSQL "select count(*) from events"`
- quando: cada um, isolado:
  `npm run -s fixture -- event --capacity 0 --price-cents 100 --status published`;
  `… --capacity 2 --price-cents 0 --status published`;
  `… --capacity 2 --price-cents 100 --status foo`;
  `… --organizer participante@catraca.test --capacity 2 --price-cents 100 --status published`;
  `… --organizer ninguem@catraca.test --capacity 2 --price-cents 100 --status published`;
  `… --capacity 2 --price-cents 100 --status published --starts-at 2020-01-01T10:00:00-03:00`
- então:
  - cada comando termina com código diferente de 0 e mensagem em stderr
  - `$PSQL "select count(*) from events"` → igual a `$N0`
- evidência esperada: saída e código de cada comando e as duas contagens
- regras: R01 (lotação ≥ 1, preço > 0, início no futuro)
