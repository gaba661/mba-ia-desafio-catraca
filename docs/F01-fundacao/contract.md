# Contrato: F01 Fundação e harness

> Não se edita depois de avaliado. Mudou o comportamento prometido: nova versão do contrato e nova avaliação.

## Pré-requisitos
- **Sessão de shell (cada chamada de Bash começa em shell novo):** no início da avaliação,
  `W=$(mktemp -d)` (fora do repositório) e um arquivo `"$W/env.sh"` com `export RAIZ=<raiz do repositório>
  EV=<pasta de evidências> TMPD="$W"` e a função `psql_q() { docker compose exec -T db psql -U catraca -d
  catraca -tA -c "$1"; }`. **Todo item e toda chamada começam com** `. <caminho literal>/env.sh && cd "$RAIZ"`
  (ou `cd "$CL"` nos itens de clone). Valores descobertos durante a avaliação (`WEB`, `API`, `PROJECT`, `KEY`,
  `CL`, `EVT`, `T0_*`) são acrescentados ao `env.sh` com `export`. Variáveis que só valem para um clone
  (`COMPOSE_PROJECT_NAME`, `CATRACA_PORT`) vão num arquivo próprio (`"$W/env-<item>.sh"`), nunca no `env.sh`
  geral.
- **Serviços:** Docker com Compose v2 em execução; `npm run up` na raiz da cópia em teste. Das linhas
  impressas pelo `up`, acrescentar ao `env.sh`:
  `grep -E '^(WEB|API|PROJECT|KEY)=' <saída do up> | sed 's/^/export /' >> "$W/env.sh"`. Nunca supor porta.
- **Banco:** consultas com `psql_q "<sql>"`, rodadas na raiz da cópia em teste (o projeto compose vem do `.env`
  dela, se existir).
- **Estado:** contas e chave da seed (README, seção Credenciais). Eventos criados com
  `npm run -s fixture -- event --organizer org.a@catraca.test --capacity 2 --price-cents 10000 --status published`
  (a última linha do stdout é um JSON; `node -pe 'JSON.parse(require("fs").readFileSync(0,"utf8").trim().split("\n").pop()).id'`
  extrai o `id`).
- **Limites de tempo:** todo comando tem limite. Medição portável por relógio: `t0=$(date +%s)` antes e
  `echo "dur=$(( $(date +%s) - t0 ))s"` depois, gravado na evidência; passou do limite = `REPROVADO`.
  Limites padrão quando o item não diz outro: `npm run up` com imagem já construída 120 s; `npm run up` em
  clone (primeira build) 600 s; `npm run down` 60 s; `npm run seed` e `npm run fixture` 30 s cada;
  `node scripts/check-artifacts.mjs` 30 s; `npm run gates` 900 s; `npm run gates -- --only unit` 600 s;
  `psql_q` 30 s; `curl` sempre com `--max-time 10`.
- **Comandos longos (teto de 10 min por chamada de Bash):** `npm run up` em clone e `npm run gates` rodam em
  segundo plano com saída em arquivo e código no fim:
  `nohup sh -c '<comando> > "$0" 2>&1; echo "exit=$?" >> "$0"' "$EV/<arquivo>.txt" >/dev/null 2>&1 &` e
  `echo "export T0_<NOME>=$(date +%s)" >> "$W/env.sh"`; depois, consultas periódicas (a cada 10 s, no máximo
  8 min por chamada) até aparecer a linha `exit=` ou estourar o limite contado a partir de `T0_<NOME>`.
- **Clone** (itens `ENV-UP-01`, `ENV-NOKEY-01`, `ENV-GATES-02`, `ENV-ART-01`, `ENV-ART-02`): procedimento de
  clone da skill evaluator — **derrubar o ambiente original antes de subir qualquer clone** (`npm run down`
  no original: o ajuste local copiado pode usar a mesma sub-rede); `git clone --quiet --branch <branch atual>
  "$RAIZ" "$W/<nome>"`; **ajuste local opcional:** copiar para o clone todos os que existirem, na raiz do
  original, dentre `.env`, `docker-compose.override.yml` e `compose.gates.override.yaml`; se o `.env` foi
  copiado, no do clone trocar `COMPOSE_PROJECT_NAME` para `<valor original>-clone` e `CATRACA_PORT` para `0`
  (porta efêmera escolhida pelo Docker; o `up` imprime a porta real). Sem nenhum desses arquivos, usar os
  padrões do repositório. Ao terminar o item, `npm run down` no clone (limite 60 s).
- **Configuração:** nenhuma variável de ambiente exigida; atrasos padrão do gateway.
- **Ferramentas:** `git`, `curl`, `awk`, Node ≥ 22 (para os `node -e` de conferência); `jq` opcional. Nada de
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
**Modo de verificação:** comandos no host, com saída, código de saída e duração capturados em arquivo.

#### `ENV-UP-01` — clone limpo sobe com um comando, com a seed carregada, sem nada instalado no host
- dado: ambiente original derrubado; clone em `$W/clone` (procedimento de clone, com a cópia opcional do
  ajuste local); `export CL="$W/clone"` no `env.sh`; nenhum `npm install` no clone
- quando: `cd "$CL" && npm run up`, em segundo plano, saída em `$EV/ENV-UP-01-up.txt` (limite 600 s)
- então:
  - `exit=0` dentro de 600 s contados de `T0_UP01`
  - a saída contém uma linha `WEB=http://localhost:<porta>`, uma `API=` com o mesmo endereço, uma `PROJECT=` e
    a linha `KEY=pk_catraca_demo_7f3a9c2e51d84b06`; contém `org.a@catraca.test`, `org.b@catraca.test` e
    `participante@catraca.test` (gravar `WEB`, `API`, `PROJECT` e `KEY` do clone num `"$W/env-clone.sh"`)
  - `curl -si --max-time 10 "$WEB/health"` → `200` e corpo `{"status":"ok"}`
  - `curl -si --max-time 10 "$WEB/"` → `200`, `Content-Type` começando com `text/html`, cabeçalho
    `Cache-Control: no-store` e o texto `Catraca` no corpo
  - `psql_q "select count(*) from users where email in ('org.a@catraca.test','org.b@catraca.test','participante@catraca.test')"` → `3`
  - `psql_q "select count(*) from partner_keys"` → `1`
  - no clone, `npm run seed` (30 s) e `npm run -s fixture -- event --capacity 1 --price-cents 100 --status draft`
    (30 s) terminam com código 0
  - depois desses comandos, `test ! -e "$CL/node_modules" && echo sem-node_modules` → `sem-node_modules`
- evidência esperada: saída do `up`, dos `curl -si`, das consultas, da seed, do fixture e do `test` em
  `ENV-UP-01.txt`

#### `ENV-UP-02` — sobe de novo depois de derrubar, com banco novo; subir duas vezes é inofensivo
- dado: no repositório em avaliação, `npm run up` (120 s, código 0); `$EVT` = id de
  `npm run -s fixture -- event --capacity 1 --price-cents 100 --status draft` (30 s);
  `psql_q "update users set name='Alterado' where email='org.b@catraca.test'"`; `npm run down` (60 s, código 0)
- quando: `npm run up` (120 s)
- então:
  - código 0; a saída traz `WEB=`, `API=`, `PROJECT=` e `KEY=` (atualizar o `env.sh`)
  - `curl -si --max-time 10 "$WEB/health"` → `200` `{"status":"ok"}`
  - banco novo: `psql_q "select count(*) from events where id = '$EVT'"` → `0` (o `down` remove o volume:
    `docs/arquitetura.md` seção 5, `down -v`)
  - seed aplicada na subida: `psql_q "select name from users where email='org.b@catraca.test'"` →
    `Organizador B`; `psql_q "select count(*) from users"` → `3`
  - subida repetida: `docker compose ps --format '{{.Service}}' | sort` e
    `docker ps --filter label=com.docker.compose.project=$PROJECT -q | wc -l | tr -d ' '` gravados; um segundo
    `npm run up` (120 s) com o ambiente de pé termina com código 0 e imprime a mesma linha `WEB=`; as duas
    consultas repetidas depois dele dão exatamente o mesmo resultado de antes
- evidência esperada: saídas dos dois `up`, do fixture, do `curl` e das consultas

#### `ENV-DOWN-01` — down encerra tudo e libera a porta
- dado: ambiente de pé por `npm run up` (com `WEB` e `PROJECT` da saída no `env.sh`)
- quando: `npm run down` (60 s)
- então:
  - código 0, com uma linha começando por `down ok`
  - `docker ps -a --filter label=com.docker.compose.project=$PROJECT -q` → vazio
  - `docker ps -a --filter label=com.docker.compose.project=$PROJECT-gates -q` → vazio
  - `docker volume ls --filter label=com.docker.compose.project=$PROJECT -q` → vazio e
    `docker network ls --filter label=com.docker.compose.project=$PROJECT -q` → vazio (prometido em
    `docs/arquitetura.md` seção 5: `docker compose down -v --remove-orphans`)
  - `curl -s -o /dev/null --max-time 3 "$WEB/health"; echo "curl=$?"` → `curl=` diferente de `0` (sem resposta)
  - um segundo `npm run down` (60 s) logo depois termina com código 0
- evidência esperada: saída do `down` e de cada consulta em `ENV-DOWN-01.txt`

#### `ENV-SEED-01` — seed repetida não falha, não duplica e restaura as contas
- dado: ambiente recém-subido (`npm run down`, `npm run up`); conta do organizador B alterada à mão:
  `psql_q "update users set role='participant', name='x' where email='org.b@catraca.test'"`
- quando: `npm run seed` duas vezes seguidas (30 s cada; código de cada uma gravado)
- então:
  - as duas execuções terminam com código 0
  - `psql_q "select count(*), count(distinct email) from users"` → `3|3`
  - `psql_q "select count(*) from partner_keys"` → `1`
  - `psql_q "select role, name from users where email='org.b@catraca.test'"` → `organizer|Organizador B` (a
    seed restaura credenciais, nome e papel: `docs/arquitetura.md` seção 5, `ON CONFLICT (email) DO UPDATE`)
  - o comando documentado por trás do `npm run seed` (`docs/arquitetura.md` seção 5),
    `docker compose exec -T app node dist/cli/seed.js` (30 s), também termina com código 0 e não muda as
    contagens acima
- evidência esperada: saídas das seeds e das consultas

#### `ENV-SEED-02` — contas, papéis, senhas e chave são as do README
- dado: ambiente de pé por `npm run up`; seção de credenciais do README extraída:
  `awk '/^## Credenciais/{f=1;next} /^## /{f=0} f' README.md > "$W/cred.txt"`
- quando: `psql_q "select email, role, name from users order by email"`
- então:
  - exatamente as três linhas `org.a@catraca.test|organizer|Organizador A`,
    `org.b@catraca.test|organizer|Organizador B`, `participante@catraca.test|participant|Participante`
  - cada valor abaixo aparece em `"$W/cred.txt"` (`grep -F -c '<valor>' "$W/cred.txt"` ≥ 1):
    `org.a@catraca.test`, `organizador-a-123`, `org.b@catraca.test`, `organizador-b-123`,
    `participante@catraca.test`, `participante-123`, `pk_catraca_demo_7f3a9c2e51d84b06`
  - nenhuma senha em texto puro:
    `psql_q "select count(*) from users where password_hash like '%organizador%' or password_hash like '%participante%'"` → `0`
  - as senhas do README conferem com o hash gravado (formato `scrypt$<N>$<r>$<p>$<salt base64>$<hash base64>`):
    ```sh
    psql_q "select email || ' ' || password_hash from users order by email" > "$W/hashes.txt"
    node -e '
    const c=require("crypto"),fs=require("fs");
    const pw={"org.a@catraca.test":"organizador-a-123","org.b@catraca.test":"organizador-b-123","participante@catraca.test":"participante-123"};
    for (const l of fs.readFileSync(process.argv[1],"utf8").trim().split("\n")) {
      const [e,h]=l.split(" "); const [alg,N,r,p,s,k]=h.split("$"); const key=Buffer.from(k,"base64");
      const d=c.scryptSync(pw[e],Buffer.from(s,"base64"),key.length,{N:+N,r:+r,p:+p,maxmem:256*1024*1024});
      console.log(e, alg==="scrypt" && c.timingSafeEqual(d,key) ? "ok" : "FALHOU");
    }' "$W/hashes.txt"
    ```
    → três linhas terminadas em `ok`
  - a chave da seed está gravada só como hash: `psql_q "select key_hash from partner_keys"` → igual à saída de
    `node -e 'console.log(require("crypto").createHash("sha256").update("pk_catraca_demo_7f3a9c2e51d84b06").digest("hex"))'`
- evidência esperada: `cred.txt`, saída das consultas, dos `grep` e do `node -e`

#### `ENV-GATES-01` — gates verdes com as três suítes de teste
- dado: `PROJECT` conhecido (saída de um `npm run up` anterior); `git diff --quiet HEAD && echo sem-alteracoes`
  → `sem-alteracoes` (nenhuma alteração em arquivo rastreado; a pasta de evidências, não rastreada, não conta)
- quando: `npm run gates`, em segundo plano, saída em `$EV/_gates.txt` (limite 900 s)
- então:
  - `exit=0` dentro de 900 s contados de `T0_GATES`
  - a saída contém, nesta ordem, `<== gate artifacts: ok`, `<== gate lint: ok`, `<== gate typecheck: ok`,
    `<== gate unit: ok`, `<== gate integration: ok`, `<== gate concurrency: ok` e uma linha começando por
    `gates: ok`
  - cada suíte executou ao menos um teste: para `S` em `unit integration concurrency`,
    `awk -v s="$S" '$0 ~ "^==> gate "s"$"{f=1} f && /Tests +[0-9]+ passed/{print; exit}' "$EV/_gates.txt"`
    imprime uma linha cujo número antes de `passed` é ≥ 1
  - nenhuma linha de resumo do vitest com `failed`: `grep -E 'Tests .*failed' "$EV/_gates.txt"` → nada
  - depois do comando, `docker ps -a --filter label=com.docker.compose.project=$PROJECT-gates -q` → vazio
- evidência esperada: `_gates.txt` e as saídas do `awk` e do `docker ps` em `ENV-GATES-01.txt`

#### `ENV-GATES-02` — `--only` roda só o gate pedido, recusa gate desconhecido e propaga falha
- dado: o mesmo de `ENV-GATES-01`
- quando: `npm run gates -- --only unit` (600 s)
- então:
  - código 0; a saída contém `<== gate unit: ok` e exatamente uma linha `Tests +N passed`, com N ≥ 1
  - a saída não contém `==> gate lint`, `==> gate integration`, `==> gate concurrency` nem `==> gate artifacts`
  - em seguida, `npm run gates -- --only artifacts` (60 s) → código 0, contém `<== gate artifacts: ok`, e
    `docker ps -a --filter label=com.docker.compose.project=$PROJECT-gates -q` continua vazio
  - em seguida, `npm run gates -- --only foo` (30 s) → código diferente de 0 e a saída cita `foo` e os gates
    válidos (`artifacts`, `lint`, `typecheck`, `unit`, `integration`, `concurrency`)
  - falha propagada: num clone descartável `$W/falha` (procedimento de clone, original derrubado), criar
    `tests/unit/falha-proposital.test.ts` com
    `import { test, expect } from 'vitest'; test('falha proposital', () => { expect(1).toBe(2); });` e rodar
    `npm run gates -- --only unit` no clone (600 s) → código diferente de 0, a saída contém
    `gates: falhou em unit`, e depois não sobra container do projeto de gates do clone
    (`docker ps -a --filter label=com.docker.compose.project=<PROJECT do clone>-gates -q` vazio; o nome vem de
    `docker compose config --format json` no clone, campo `name`)
- evidência esperada: saída dos quatro comandos e das consultas

#### `ENV-ART-01` — check-artifacts passa no repositório e o modo final aponta o que falta
- dado: `git diff --quiet HEAD && echo sem-alteracoes` → `sem-alteracoes`; clone sem Docker em `$W/art1`
  (`git clone`, sem ajuste) com todas as features marcadas como não concluídas:
  `node -e 'const fs=require("fs"),f="docs/state.json",s=JSON.parse(fs.readFileSync(f,"utf8"));for(const k in s.features)s.features[k].status="pending";fs.writeFileSync(f,JSON.stringify(s,null,2)+"\n")'`
- quando: no repositório em avaliação, `node scripts/check-artifacts.mjs; echo "exit=$?"` (30 s)
- então:
  - `exit=0`, sem nenhuma linha começando por `FALHA` (arquivos não rastreados `eval-draft-*` e
    `eval-evidence-*` da avaliação em curso são ignorados)
  - no clone `$W/art1`, `node scripts/check-artifacts.mjs --final; echo "exit=$?"` (30 s) → `exit=1`, com ao
    menos uma linha `FALHA` que cita `F01`
- evidência esperada: saída dos dois comandos

#### `ENV-ART-02` — check-artifacts reprova mapa incompleto e commit com atribuição
- dado: clone sem Docker em `$W/art2` (`git clone`, sem ajuste), com `git config user.email x@x.test` e
  `git config user.name x` no clone; no clone, a linha do mapa que começa com `| AC-F01-07` removida de
  `docs/F01-fundacao/contract.md`:
  `node -e 'const fs=require("fs"),f="docs/F01-fundacao/contract.md";fs.writeFileSync(f,fs.readFileSync(f,"utf8").split("\n").filter(l=>!l.startsWith("| AC-F01-07")).join("\n"))'`
- quando: no clone, `node scripts/check-artifacts.mjs; echo "exit=$?"` (30 s)
- então:
  - `exit=1` e uma linha `FALHA` que cita `AC-F01-07`
  - em seguida, `git checkout -- docs/F01-fundacao/contract.md`,
    `git -c core.hooksPath=/dev/null commit --allow-empty -m "teste" -m "Co-Authored-By: X <x@x.test>"` e
    `node scripts/check-artifacts.mjs; echo "exit=$?"` (30 s) → `exit=1` e uma linha `FALHA` sobre atribuição
    em commit (cita o hash do commit ou `Co-Authored-By`)
- evidência esperada: saída dos comandos em `ENV-ART-02.txt`

#### `ENV-NOKEY-01` — sobe sem `.env`, sem chave de pagamento nem segredo externo
- dado: ambiente original e outros clones derrubados; clone em `$W/nokey` (procedimento de clone); se o
  clone recebeu `.env`, gravar só as duas variáveis dele em `"$W/env-nokey.sh"`
  (`export COMPOSE_PROJECT_NAME=<original>-clone CATRACA_PORT=0`) e apagar o arquivo:
  `rm -f "$W/nokey/.env"`; cada chamada deste item faz `. "$W/env.sh" && . "$W/env-nokey.sh" 2>/dev/null; cd "$W/nokey"`;
  nenhuma outra variável exportada
- quando: `npm run up`, em segundo plano, saída em `$EV/ENV-NOKEY-01-up.txt` (limite 600 s)
- então:
  - prova principal: `exit=0` dentro do limite, `test ! -e "$W/nokey/.env" && echo sem-env` → `sem-env`, e
    `curl -si --max-time 10 "<WEB impresso>/health"` → `200` `{"status":"ok"}`
  - a saída do `up` não contém `is not set`; `docker compose config > "$W/cfg.yml" 2> "$W/cfg.err"` → código 0
    e `grep -c 'is not set' "$W/cfg.err"` → `0`
  - nenhuma variável do serviço `app` com nome de chave ou segredo externo:
    `docker compose config --format json | node -e 'const c=JSON.parse(require("fs").readFileSync(0,"utf8"));const k=Object.keys(c.services.app.environment||{});const m=k.filter(n=>/KEY|SECRET|TOKEN|STRIPE|PAYMENT|GATEWAY_URL/i.test(n));console.log(m.length?"encontradas: "+m.join(","):"nenhuma")'`
    → `nenhuma`
  - ao terminar o item: `npm run down` no clone (60 s) com código 0
- evidência esperada: saída do `up`, `cfg.err`, resultado do `grep` e da checagem de variáveis em
  `ENV-NOKEY-01.txt`

#### `ENV-DOC-01` — AGENTS.md com os comandos e o mapa; CLAUDE.md aponta para ele
- dado: repositório em avaliação
- quando: `cat AGENTS.md CLAUDE.md`
- então:
  - `CLAUDE.md` contém `@AGENTS.md`
  - `AGENTS.md` contém `npm run up`, `npm run down` e `npm run gates`, e cita `docs/prd.md`, `docs/state.json`
    e a pasta das features (`docs/F0` ou `docs/Fxx-`)
  - `AGENTS.md` não diz que algum comando ainda não existe:
    `grep -inE 'ainda não (existe|existem|implementad)|não (estão|está) implementad|até ela ser concluída' AGENTS.md`
    → nada
  - todo `npm run <nome>` citado em `AGENTS.md` existe no `package.json`:
    `node -e 'const fs=require("fs");const s=JSON.parse(fs.readFileSync("package.json","utf8")).scripts;const m=[...fs.readFileSync("AGENTS.md","utf8").matchAll(/npm run ([a-z][a-z:-]*)/g)].map(x=>x[1]);const f=m.filter(n=>!(n in s));console.log(f.length?"faltam: "+f.join(","):"ok")'` → `ok`
- evidência esperada: saída dos comandos

## CLI de fixtures
**Modo de verificação:** comandos no host com o ambiente de pé (limite 30 s por comando); estado conferido
pelo banco (`psql_q`).

#### `CLI-FIX-01` — fixture cria evento publicado e imprime o id
- dado: ambiente de pé por `npm run up`
- quando: `npm run -s fixture -- event --organizer org.a@catraca.test --capacity 2 --price-cents 10000 --status published`
- então:
  - código 0; a última linha do stdout é um JSON com `id` casando `^evt_[a-z2-7]{12}$`, `status`
    `"published"`, `capacity` `2`, `priceCents` `10000`, `organizerEmail` `"org.a@catraca.test"` e `startsAt`
    terminando em `-03:00` (acrescentar `export EVT=<id>` ao `env.sh`)
  - `psql_q "select e.status, e.capacity, e.price_cents, e.occupied, u.email, e.starts_at > now(), e.published_at is not null from events e join users u on u.id = e.organizer_id where e.id = '$EVT'"`
    → `published|2|10000|0|org.a@catraca.test|t|t`
  - sem `--organizer`: `npm run -s fixture -- event --capacity 1 --price-cents 500 --status published` → código
    0 e JSON com `organizerEmail` `"org.a@catraca.test"`
- evidência esperada: saída do fixture e da consulta
- regras: R02 (só `published` é vendável; o fixture grava esse status)

#### `CLI-FIX-02` — rascunho, cancelado e cancel-event
- dado: ambiente de pé; `PUB` = id de `npm run -s fixture -- event --capacity 3 --price-cents 2000 --status published`
  (gravado no `env.sh`)
- quando: `npm run -s fixture -- cancel-event "$PUB"`
- então:
  - código 0 e JSON `{"id":"<PUB>","status":"cancelled","changed":true}`
  - `psql_q "select status, occupied, cancelled_at is not null from events where id = '$PUB'"` → `cancelled|0|t`
  - repetir `cancel-event "$PUB"` → código 0 e `"changed":false`, status continua `cancelled`
  - `DRAFT` = id de `npm run -s fixture -- event --organizer org.b@catraca.test --capacity 1 --price-cents 100 --status draft`
    → JSON com `status` `"draft"`; `psql_q "select status, published_at is null from events where id = '$DRAFT'"` → `draft|t`;
    `cancel-event "$DRAFT"` → código 0, `"changed":false`, e a consulta continua `draft|t`
  - `npm run -s fixture -- event --capacity 2 --price-cents 100 --status cancelled` → JSON com `status`
    `"cancelled"`; no banco `status = cancelled`, `occupied = 0` e `cancelled_at` preenchido
  - `npm run -s fixture -- cancel-event evt_aaaaaaaaaaaa` → código diferente de 0 e `{"error":"event_not_found"}`
- evidência esperada: saída de cada comando e das consultas
- regras: R02, R11 (só evento publicado é cancelado; cancelamento é irreversível)

#### `CLI-FIX-03` — fixture recusa argumentos inválidos sem gravar nada
- dado: ambiente de pé; `N0` = `psql_q "select count(*) from events"` (gravado no `env.sh`)
- quando: cada um, isolado:
  `npm run -s fixture -- event --capacity 0 --price-cents 100 --status published`;
  `… --capacity 2 --price-cents 0 --status published`;
  `… --capacity 2 --price-cents 100 --status foo`;
  `… --organizer participante@catraca.test --capacity 2 --price-cents 100 --status published`;
  `… --organizer ninguem@catraca.test --capacity 2 --price-cents 100 --status published`;
  `… --capacity 2 --price-cents 100 --status published --starts-at 2020-01-01T10:00:00-03:00`
- então:
  - cada comando termina com código diferente de 0 e mensagem em stderr
  - `psql_q "select count(*) from events"` → igual a `N0`
- evidência esperada: saída e código de cada comando e as duas contagens
- regras: R01 (lotação ≥ 1, preço > 0, início no futuro)
