# Contrato: F02 Contas e sessão

> Não se edita depois de avaliado. Mudou o comportamento prometido: nova versão do contrato e nova avaliação.

## Pré-requisitos
- **Sessão de shell (cada chamada de Bash começa em shell novo):** no início da avaliação, `W=$(mktemp -d)`
  (fora do repositório) e um arquivo `"$W/env.sh"` com `export W="$W" RAIZ=<raiz do repositório> EV=<pasta de
  evidências> TMPD="$W"`. **Todo item e toda chamada começam com** `. <caminho literal>/env.sh && cd "$RAIZ"`.
  Valores descobertos durante a avaliação (`WEB`, `API`, `PROJECT`, `KEY`, `S`, `T0_*`, tokens) são
  acrescentados ao `env.sh` com `export`.
- **Sufixo único** (para não depender do estado do banco): `echo "export S=$(date +%s)" >> "$W/env.sh"` uma vez,
  no início. Todo e-mail criado por este contrato tem a forma `<nome>.$S@exemplo.test`.
- **Funções auxiliares** (acrescentar ao `env.sh` uma vez, literalmente; valem em bash e zsh):
  ```sh
  cat >> "$W/env.sh" <<'EOF'
  # psql_q <sql>: consulta no banco do produto, com limite de 30 s no servidor.
  psql_q() { docker compose exec -T -e PGOPTIONS='-c statement_timeout=30000' db psql -U catraca -d catraca -tA -c "$1"; }
  # req <persona> <base> <args do curl…>: requisição com o cookie jar da persona; cabeçalhos em $EV/<base>.h,
  # corpo em $EV/<base>.html; imprime só o status HTTP. Nunca segue redirecionamento.
  req() { p=$1; b=$2; shift 2; curl -s --max-time 10 -c "$TMPD/$p.jar" -b "$TMPD/$p.jar" -D "$EV/$b.h" -o "$EV/$b.html" "$@"; tr -d '\r' < "$EV/$b.h" | awk 'NR==1{print $2}'; }
  # hdr <base> <Nome>: valor(es) do cabeçalho (nome sem distinção de maiúsculas).
  hdr() { tr -d '\r' < "$EV/$1.h" | grep -i "^$2:" | sed 's/^[^:]*: *//'; }
  # loc <base>: Location normalizado (Location absoluto que começa com $WEB vira caminho relativo).
  loc() { l=$(hdr "$1" Location | head -n 1); case "$l" in "$WEB"*) l=${l#"$WEB"};; esac; printf '%s\n' "$l"; }
  # locpath <base>: só o caminho do Location normalizado, sem query.
  locpath() { loc "$1" | sed 's/[?#].*$//'; }
  # nextof <base>: valor decodificado do parâmetro next no Location.
  nextof() { node -e 'const u=new URL(process.argv[1],"http://h.invalid");process.stdout.write((u.searchParams.get("next")??"")+"\n")' -- "$(loc "$1")"; }
  # seguir <persona> <base-origem> <base-destino>: GET no Location (normalizado) da origem; imprime o status.
  seguir() { req "$1" "$3" "$WEB$(loc "$2")"; }
  # ckset <base>: quantas linhas Set-Cookie criam catraca_session com valor não vazio.
  ckset() { hdr "$1" Set-Cookie | grep -c '^catraca_session=[^;]'; }
  # tok <persona>: valor atual do cookie catraca_session no jar da persona (vazio se não houver).
  tok() { awk '$6=="catraca_session"{v=$7} END{print v}' "$TMPD/$1.jar" 2>/dev/null; }
  # sha <texto>: sha256 hex (o "--" protege token que começa com "-").
  sha() { node -e 'process.stdout.write(require("crypto").createHash("sha256").update(process.argv[1]).digest("hex"))' -- "$1"; }
  # attr <nome> <valor>: regex de atributo HTML tolerante a aspas simples ou duplas.
  attr() { echo "$1=[\"']$2[\"']"; }
  # navx <base>: o elemento <nav>…</nav> do HTML, numa linha. navtem <base> <regex>: contagem no nav.
  navx() { tr -d '\r\n' < "$EV/$1.html" | grep -o '<nav[^>]*>.*</nav>'; }
  navtem() { navx "$1" | grep -Ec -- "$2"; }
  # has <base> <texto>: linhas do HTML com o texto literal. tem <base> <regex>: idem com regex estendida.
  has() { grep -F -c -- "$2" "$EV/$1.html"; }
  tem() { grep -E -c -- "$2" "$EV/$1.html"; }
  # campo <base> <nome>: value decodificado do <input name="<nome>"> (ou "(sem campo)").
  campo() { node -e 'const fs=require("fs");const h=fs.readFileSync(process.argv[1],"utf8");const n=process.argv[2];const dec=s=>s.replace(/&#x([0-9a-f]+);/gi,(_,x)=>String.fromCodePoint(parseInt(x,16))).replace(/&#(\d+);/g,(_,d)=>String.fromCodePoint(+d)).replace(/&quot;/g,"\"").replace(/&apos;/g,"\x27").replace(/&lt;/g,"<").replace(/&gt;/g,">").replace(/&amp;/g,"&");for(const t of h.match(/<input\b[^>]*>/gi)||[]){const a={};for(const m of t.matchAll(/([a-zA-Z-]+)\s*=\s*("([^"]*)"|\x27([^\x27]*)\x27|([^\s>]+))/g))a[m[1].toLowerCase()]=m[3]??m[4]??m[5];if(a.name===n){console.log(dec(a.value??""));process.exit(0)}}console.log("(sem campo)")' -- "$EV/$1.html" "$2"; }
  # novas <base-resposta> <base-limpa> [valores digitados…]: textos visíveis da resposta que não existem no
  # formulário limpo, ignorando os que contêm algum valor digitado. Pelo menos uma linha = há mensagem de erro.
  novas() { r=$1; l=$2; shift 2; node -e 'const fs=require("fs");const txt=f=>fs.readFileSync(f,"utf8").replace(/<(script|style)\b[\s\S]*?<\/\1>/gi," ").split(/<[^>]*>/).map(s=>s.replace(/\s+/g," ").trim()).filter(Boolean);const [limpo,resp,...ign]=process.argv.slice(1);const L=new Set(txt(limpo));for(const t of txt(resp))if(!L.has(t)&&!ign.some(v=>v&&t.includes(v)))console.log(t)' -- "$EV/$l.html" "$EV/$r.html" "$@"; }
  # bg <nome> <comando…>: roda em segundo plano; saída em $EV/_<nome>.txt, que termina com "exit=N fim=<epoch>".
  bg() { n=$1; shift; nohup sh -c '"$@" > "$0" 2>&1; echo "exit=$? fim=$(date +%s)" >> "$0"' "$EV/_$n.txt" "$@" >/dev/null 2>&1 & t=$(date +%s); eval "export T0_$n=$t"; echo "export T0_$n=$t" >> "$W/env.sh"; }
  # espera <nome> <limite s>: consulta a cada 2 s; imprime "exit=N dur=Ns" (retorno 0), "LIMITE" (retorno 1)
  # ou "ainda rodando" após 480 s nesta chamada (retorno 2: chamar de novo).
  espera() { n=$1; lim=$2; eval "t0=\$T0_$n"; c0=$(date +%s); f="$EV/_$n.txt"; while ! grep -q '^exit=' "$f" 2>/dev/null; do now=$(date +%s); if [ $((now - t0)) -ge "$lim" ]; then echo "LIMITE $n ${lim}s"; return 1; fi; if [ $((now - c0)) -ge 480 ]; then echo "ainda rodando $n"; return 2; fi; sleep 2; done; e=$(sed -n 's/^exit=\([0-9]*\).*/\1/p' "$f"); fim=$(sed -n 's/^exit=[0-9]* fim=\([0-9]*\).*/\1/p' "$f"); echo "exit=$e dur=$((fim - t0))s"; [ $((fim - t0)) -le "$lim" ]; }
  EOF
  ```
  "Jar novo" num item significa `rm -f "$TMPD/<persona>.jar"` antes da primeira requisição da persona.
  A persona `vis` (visitante) é **sempre** jar novo e nunca faz login; quando um item precisa de visitante que
  depois entra, usa outra persona.
- **Critérios comuns** (valem para todos os itens):
  - **aceito** (cadastro ou login bem-sucedido): status `3xx` com `Location` não vazio e `ckset` ≥ 1.
  - **rejeitado** (cadastro ou login recusado): status `4xx` ou `200`, `ckset` = `0`, nenhuma linha nova no
    banco e mensagem presente (o texto literal quando o PRD fixa um; senão `novas` imprime pelo menos uma linha).
  - **guard de visitante:** status `302`, `locpath` = `/entrar`, `nextof` = caminho pedido (decodificado).
  - **guard de participante:** status `403` com `Acesso restrito a organizadores`.
  - Destino de redirecionamento é conferido seguindo o `Location` (`seguir`) e olhando a página autenticada,
    não pelo texto exato do `Location`, exceto quando ele vem de um `next` pedido.
- **Serviços:** Docker com Compose v2 em execução; `bg up npm run up` na raiz e `espera up 600` (a primeira
  subida da branch constrói a imagem; repetir `espera` enquanto retornar 2). Das linhas impressas, acrescentar ao
  `env.sh`: `grep -E '^(WEB|API|PROJECT|KEY)=' "$EV/_up.txt" | sed 's/^/export /' >> "$W/env.sh"`. Nunca supor
  porta.
- **Banco:** consultas com `psql_q "<sql>"`, rodadas na raiz do repositório em avaliação.
- **Estado:** contas da seed (README, seção Credenciais): `org.a@catraca.test` / `organizador-a-123`
  (Organizador A), `org.b@catraca.test` / `organizador-b-123` (Organizador B), `participante@catraca.test` /
  `participante-123` (Participante). Contas novas são criadas pelos próprios itens via `POST $WEB/cadastro`.
  Nenhum evento é necessário.
- **Limites de tempo:** todo comando tem limite. `curl` sempre com `--max-time 10` (dentro de `req`); `psql_q`
  30 s (`statement_timeout` no servidor); `npm run seed` 30 s; `npm run down` 60 s; `npm run up` com a imagem já
  construída 180 s; primeira `npm run up` da branch 600 s; `npm run gates` 900 s. Comandos do harness rodam
  sempre por `bg` + `espera` (duração medida pela linha `fim=`); passou do limite = `REPROVADO`.
- **Configuração:** nenhuma variável de ambiente exigida.
- **Ferramentas:** `curl`, `awk`, `grep`, `sed` (sem `-i`), Node ≥ 22 (`sha`, `nextof`, `campo`, `novas`);
  `playwright-cli` opcional para screenshot (evidência adicional; o veredito vem sempre do status, dos
  cabeçalhos, do HTML e do banco). Comandos válidos em Linux e macOS.

## Gates
- `npm run gates` — código 0, com a contagem de testes de cada suíte na saída **e** as suítes de teste da F02
  nomeadas na saída com contagem > 0 (ver `GATE-F02-01`).

#### `GATE-F02-01` — gates verdes com as suítes da F02 (guards, sessão, cadastro e login)
- dado: `git diff --quiet HEAD && echo sem-alteracoes` → `sem-alteracoes`
- quando: `bg gates npm run gates` e `espera gates 900` (repetir enquanto retornar 2)
- então:
  - `exit=0` e `dur` ≤ 900 s; a saída contém `<== gate unit: ok`, `<== gate integration: ok`,
    `<== gate concurrency: ok` e uma linha começando por `gates: ok`
  - `grep -E 'Tests .*failed' "$EV/_gates.txt"` → nada
  - suítes da F02 nomeadas, cada uma com N ≥ 1 testes (linhas do vitest `|projeto| <arquivo> (N tests)`):
    - `grep -Ei '\|integration\| tests/integration/[^ ]*guard[^ ]*\.test\.ts \([1-9][0-9]* tests?\)' "$EV/_gates.txt"` → ao menos 1 linha
      (cobre `requireUser`, `requireParticipant` e `requireOrganizer`)
    - `grep -Ei '\|integration\| tests/integration/[^ ]*(auth|sess|login|cadastro|conta)[^ ]*\.test\.ts \([1-9][0-9]* tests?\)' "$EV/_gates.txt"` → ao menos 1 linha
    - `grep -Ei '\|unit\| tests/unit/[^ ]*(account|conta|signup|cadastro)[^ ]*\.test\.ts \([1-9][0-9]* tests?\)' "$EV/_gates.txt"` → ao menos 1 linha
- evidência esperada: `_gates.txt` e a saída dos `grep` em `GATE-F02-01.txt`

## Mapa de cobertura
| Critério (ID do PRD + texto) | Itens |
|---|---|
| AC-F02-01 Visitante cria conta com nome, e-mail e senha e já sai logado como participante. | `UI-CAD-01`, `UI-NAV-01` |
| AC-F02-02 E-mail repetido, e-mail mal formado ou senha com menos de 8 caracteres são rejeitados com mensagem, sem criar conta. | `UI-CAD-02`, `UI-CAD-03` |
| AC-F02-03 Login com credenciais corretas entra; com erradas, mostra "E-mail ou senha inválidos" sem dizer qual errou. | `UI-LOGIN-01`, `UI-LOGIN-02`, `UI-LOGIN-03` |
| AC-F02-04 Logout encerra a sessão: a mesma sessão não acessa mais página protegida. | `UI-LOGOUT-01`, `UI-SESSAO-01` |
| AC-F02-05 O cadastro pelo produto nunca cria organizador, mesmo com campo de papel forjado na requisição. | `UI-CAD-04` |
| AC-F02-06 Visitante que abre `/organizador` é levado ao login; participante recebe "Acesso restrito a organizadores"; organizador da seed entra (R13). | `UI-ACESSO-01`, `UI-ACESSO-02`, `UI-ACESSO-03` |
| CX-01 As três contas criadas pela seed entram pelo login com as credenciais do README, inclusive depois de `npm run down` + `npm run up` e de rodar a seed de novo. | `E2E-SEED-01`, `UI-LOGIN-01` |
| Provê (PRD, F02): sessão por cookie e `currentUser` | `UI-SESSAO-01` |
| Provê (PRD, F02): navegação conforme o papel | `UI-NAV-01` |
| Provê (PRD, F02): guards `requireUser` e `requireParticipant` (sem rota própria na F02; verificados pelo gate, com as suítes de integração da F02 nomeadas e contagem > 0) e `requireOrganizer` (também pela borda) | `GATE-F02-01`, `UI-ACESSO-01`, `UI-ACESSO-02` |

## UI
**Modo de verificação:** `curl` com cookie jar por persona (função `req`), conferindo status, cabeçalhos
(`hdr`, `loc`, `ckset`), trechos do HTML (`has`, `tem`, `navtem`, `campo`, `novas`) e o banco (`psql_q`). Com
`playwright-cli` disponível, screenshot de `/cadastro`, `/entrar`, `/organizador` (participante e organizador)
como evidência adicional, nunca como único critério.

#### `UI-CAD-01` — cadastro válido cria participante e já sai logado
- dado: jar novo da persona `ana`
- quando: `req ana UI-CAD-01-a --data-urlencode "name=Ana Teste $S" --data-urlencode "email= Ana.$S@Exemplo.TEST " --data-urlencode 'password=senha123' "$WEB/cadastro"`
  (senha de exatamente 8 caracteres; e-mail com espaços e maiúsculas)
- então:
  - **aceito**: status `3xx`, `loc UI-CAD-01-a` não vazio, `ckset UI-CAD-01-a` ≥ 1, `tok ana` não vazio
  - `psql_q "select role, name from users where email = 'ana.$S@exemplo.test'"` → `participant|Ana Teste $S`
    (e-mail gravado em minúsculas, sem espaços)
  - `psql_q "select password_hash like 'scrypt\$%', password_hash like '%senha123%' from users where email = 'ana.$S@exemplo.test'"` → `t|f`
  - `psql_q "select count(*) from sessions s join users u on u.id = s.user_id where u.email = 'ana.$S@exemplo.test' and s.id = '$(sha "$(tok ana)")'"` → `1`
  - já logado: `seguir ana UI-CAD-01-a UI-CAD-01-b` → `200`; `navx UI-CAD-01-b` contém `Ana Teste $S`;
    `navtem UI-CAD-01-b "$(attr action /sair)"` ≥ 1; `navtem UI-CAD-01-b "$(attr href /entrar)"` → `0`
  - como participante: `req ana UI-CAD-01-c "$WEB/organizador"` → `403` com `Acesso restrito a organizadores`
  - a conta nova entra pelo login (jar novo `ana2`):
    `req ana2 UI-CAD-01-d --data-urlencode "email=ana.$S@exemplo.test" --data-urlencode 'password=senha123' "$WEB/entrar"`
    → **aceito**
- evidência esperada: `.h`/`.html` de cada requisição, saída das consultas em `UI-CAD-01.txt`

#### `UI-CAD-02` — e-mail repetido é rejeitado com mensagem, sem criar conta
- dado: formulário limpo `req vis UI-CAD-02-0 "$WEB/cadastro"` → `200`; jar novo `dup`; conta criada com
  `req dup UI-CAD-02-1 --data-urlencode "name=Dup $S" --data-urlencode "email=dup.$S@exemplo.test" --data-urlencode 'password=senha-dup-1' "$WEB/cadastro"`
  → **aceito**; `echo "export N0=$(psql_q 'select count(*) from users')" >> "$W/env.sh"`
- quando: jar novo `dup2`; `req dup2 UI-CAD-02-a --data-urlencode 'name=Outra Pessoa' --data-urlencode "email=dup.$S@exemplo.test" --data-urlencode 'password=outrasenha1' "$WEB/cadastro"`
- então:
  - **rejeitado**: status `4xx` ou `200`; `ckset UI-CAD-02-a` → `0`; `tok dup2` vazio
  - mensagem: `novas UI-CAD-02-a UI-CAD-02-0 "dup.$S@exemplo.test" 'Outra Pessoa'` imprime ao menos uma linha
  - `has UI-CAD-02-a 'outrasenha1'` → `0` (senha não volta no HTML)
  - o mesmo POST trocando só o e-mail, cada um num jar novo, dá o mesmo resultado (rejeitado, com mensagem):
    `b` com `DUP.$S@EXEMPLO.TEST` (`novas UI-CAD-02-b UI-CAD-02-0 "DUP.$S@EXEMPLO.TEST" "dup.$S@exemplo.test" 'Outra Pessoa'`)
    e `c` com o e-mail da seed `participante@catraca.test`
    (`novas UI-CAD-02-c UI-CAD-02-0 'participante@catraca.test' 'Outra Pessoa'`)
  - `psql_q "select count(*) from users"` → igual a `N0`
  - a conta da seed não mudou: `psql_q "select name, role from users where email = 'participante@catraca.test'"`
    → `Participante|participant`; jar novo `parok`,
    `req parok UI-CAD-02-d --data-urlencode 'email=participante@catraca.test' --data-urlencode 'password=participante-123' "$WEB/entrar"`
    → **aceito**
- evidência esperada: `.h`/`.html` de todas as requisições, saída de `novas`, contagens e consultas

#### `UI-CAD-03` — e-mail mal formado, senha curta e nome vazio são rejeitados com mensagem, sem criar conta
- dado: formulário limpo `req vis UI-CAD-03-0 "$WEB/cadastro"` → `200`;
  `echo "export N0=$(psql_q 'select count(*) from users')" >> "$W/env.sh"`
- quando: cada `POST $WEB/cadastro` abaixo, isolado, cada um num jar novo `inv`
  (`req inv UI-CAD-03-<letra> --data-urlencode "name=<nome>" --data-urlencode "email=<email>" --data-urlencode "password=<senha>" "$WEB/cadastro"`):
  - `a`: name `Ana`, email `ana exemplo@x.test`, password `senha123`
  - `b`: name `Ana`, email `@exemplo.test`, password `senha123`
  - `c`: name `Ana`, email `ana@@x.test`, password `senha123`
  - `d`: name `Curta`, email `curta.$S@exemplo.test`, password `1234567` (7 caracteres)
  - `e`: name `Vazia`, email `vazia.$S@exemplo.test`, password vazia
  - `f`: name `   ` (só espaços), email `semnome.$S@exemplo.test`, password `senha123`
- então:
  - todos **rejeitados**: status `4xx` ou `200` e `ckset` → `0`
  - todos com mensagem: `novas UI-CAD-03-<letra> UI-CAD-03-0 '<nome>' '<email>'` imprime ao menos uma linha
  - `has UI-CAD-03-d '1234567'` → `0` (senha não volta no HTML)
  - `psql_q "select count(*) from users"` → igual a `N0`;
    `psql_q "select count(*) from users where email in ('curta.$S@exemplo.test','vazia.$S@exemplo.test','semnome.$S@exemplo.test','@exemplo.test','ana@@x.test','ana exemplo@x.test')"` → `0`
- evidência esperada: `.h`/`.html` das seis tentativas, saída de `novas` e as contagens

#### `UI-CAD-04` — campo de papel forjado é ignorado: o cadastro nunca cria organizador
- dado: `echo "export O0=$(psql_q "select count(*) from users where role = 'organizer'")" >> "$W/env.sh"`
  (esperado `2`); jars novos `forja1` e `forja2`
- quando: `req forja1 UI-CAD-04-a --data-urlencode "name=Forja $S" --data-urlencode "email=forja1.$S@exemplo.test" --data-urlencode 'password=senha1234' --data-urlencode 'role=organizer' --data-urlencode 'papel=organizador' --data-urlencode 'isOrganizer=true' "$WEB/cadastro"`
- então:
  - **aceito**; `psql_q "select role from users where email = 'forja1.$S@exemplo.test'"` → `participant`
  - `req forja1 UI-CAD-04-b "$WEB/organizador"` → `403`, com `has UI-CAD-04-b 'Acesso restrito a organizadores'` ≥ 1
  - corpo JSON forjado:
    `req forja2 UI-CAD-04-c -H 'Content-Type: application/json' --data "{\"name\":\"Forja Json\",\"email\":\"forja2.$S@exemplo.test\",\"password\":\"senha1234\",\"role\":\"organizer\"}" "$WEB/cadastro"`
    → status `3xx`, `4xx` ou `200` (nunca `5xx`);
    `psql_q "select count(*) from users where email = 'forja2.$S@exemplo.test' and role <> 'participant'"` → `0`
  - `psql_q "select count(*) from users where role = 'organizer'"` → igual a `O0`
- evidência esperada: `.h`/`.html` das três requisições e as consultas

#### `UI-LOGIN-01` — as três contas da seed entram com as credenciais do README
- dado: seção de credenciais do README extraída:
  `awk '/^## Credenciais/{f=1;next} /^## /{f=0} f' README.md > "$W/cred.txt"`; cada valor
  `org.a@catraca.test`, `organizador-a-123`, `org.b@catraca.test`, `organizador-b-123`,
  `participante@catraca.test`, `participante-123` aparece em `"$W/cred.txt"` (`grep -F -c` ≥ 1); jars novos
  `orga`, `orgb`, `par`
- quando: para cada conta, `req <persona> UI-LOGIN-01-<persona> --data-urlencode 'email=<e-mail>' --data-urlencode 'password=<senha>' "$WEB/entrar"`
- então:
  - as três **aceitas**
  - `seguir <persona> UI-LOGIN-01-<persona> UI-LOGIN-01-<persona>-d` → `200`, e `navx` dessa página contém o
    nome da conta (`Organizador A`, `Organizador B`, `Participante`) e `navtem … "$(attr action /sair)"` ≥ 1
  - `req orga UI-LOGIN-01-orga-p "$WEB/organizador"` e `req orgb UI-LOGIN-01-orgb-p "$WEB/organizador"` → `200`
    sem `Acesso restrito a organizadores`; `req par UI-LOGIN-01-par-p "$WEB/organizador"` → `403` com
    `Acesso restrito a organizadores`
  - e-mail com maiúsculas e espaços entra: jar novo `orga2`,
    `req orga2 UI-LOGIN-01-maiusc --data-urlencode 'email= ORG.A@CATRACA.TEST ' --data-urlencode 'password=organizador-a-123' "$WEB/entrar"`
    → **aceito**, e `req orga2 UI-LOGIN-01-maiusc-p "$WEB/organizador"` → `200`
- evidência esperada: `cred.txt`, `grep`, `.h`/`.html` de cada requisição

#### `UI-LOGIN-02` — credenciais erradas mostram "E-mail ou senha inválidos" sem dizer qual errou
- dado: `echo "export N0=$(psql_q 'select count(*) from sessions')" >> "$W/env.sh"`; cada tentativa num jar novo `err`
- quando: `req err UI-LOGIN-02-a --data-urlencode 'email=org.a@catraca.test' --data-urlencode 'password=errada-123' "$WEB/entrar"` (senha errada)
- então:
  - `a` **rejeitado**: status `4xx` ou `200`; `ckset UI-LOGIN-02-a` → `0`;
    `has UI-LOGIN-02-a 'E-mail ou senha inválidos'` ≥ 1; `tem UI-LOGIN-02-a "$(attr action /entrar)"` ≥ 1
  - `b` (e-mail inexistente):
    `req err UI-LOGIN-02-b --data-urlencode "email=ninguem.$S@exemplo.test" --data-urlencode 'password=organizador-a-123' "$WEB/entrar"`;
    `c` (senha certa com maiúsculas):
    `req err UI-LOGIN-02-c --data-urlencode 'email=org.a@catraca.test' --data-urlencode 'password=ORGANIZADOR-A-123' "$WEB/entrar"`;
    `d` (campos vazios): `req err UI-LOGIN-02-d --data-urlencode 'email=' --data-urlencode 'password=' "$WEB/entrar"`
    — cada um **rejeitado** com `E-mail ou senha inválidos`; `a` e `b` com o mesmo status
  - nenhuma resposta diz qual campo errou:
    `cat "$EV"/UI-LOGIN-02-[abcd].html | grep -ciE 'senha incorreta|senha errada|n[aã]o cadastrad|n[aã]o encontrad|inexistente|n[aã]o existe'` → `0`
  - `a` e `b` têm o mesmo HTML tirando o e-mail digitado:
    `sed 's/org\.a@catraca\.test//g' "$EV/UI-LOGIN-02-a.html" > "$W/la.html"`;
    `sed "s/ninguem\.$S@exemplo\.test//g" "$EV/UI-LOGIN-02-b.html" > "$W/lb.html"`;
    `cmp "$W/la.html" "$W/lb.html" && echo iguais` → `iguais`
  - `psql_q "select count(*) from sessions"` → igual a `N0`
- evidência esperada: `.h`/`.html` das quatro tentativas, saída do `grep`, do `cmp` e das contagens

#### `UI-LOGIN-03` — `next=` leva de volta ao destino pedido, só com caminho interno
- dado: jars novos por tentativa
- quando: `req vis UI-LOGIN-03-a "$WEB/entrar?next=%2Forganizador"`
- então:
  - `a`: status `200`; `campo UI-LOGIN-03-a next` → `/organizador`
  - `b` (organizador com `next` diferente do destino padrão): jar novo `nb`,
    `req nb UI-LOGIN-03-b --data-urlencode 'email=org.b@catraca.test' --data-urlencode 'password=organizador-b-123' --data-urlencode 'next=/?x=1' "$WEB/entrar"`
    → **aceito** e `loc UI-LOGIN-03-b` → `/?x=1`
  - `c` (participante): jar novo `par`,
    `req par UI-LOGIN-03-c --data-urlencode 'email=participante@catraca.test' --data-urlencode 'password=participante-123' --data-urlencode 'next=/?y=2' "$WEB/entrar"`
    → **aceito** e `loc UI-LOGIN-03-c` → `/?y=2`
  - `d` (next externo ignorado): para cada `<k>`/`<next>` em `d1` `https://exemplo.com/`, `d2` `//exemplo.com/`,
    `d3` `/\exemplo.com/`, `d4` `javascript:alert(1)`, jar novo `nd`,
    `req nd UI-LOGIN-03-<k> --data-urlencode 'email=org.a@catraca.test' --data-urlencode 'password=organizador-a-123' --data-urlencode 'next=<next>' "$WEB/entrar"`
    → **aceito**; `loc UI-LOGIN-03-<k>` começa com `/`, não começa com `//` nem com `/\`, e não contém
    `exemplo.com` nem `javascript`; `seguir nd UI-LOGIN-03-<k> UI-LOGIN-03-<k>-d` → `200`
  - `e` (cadastro com `next`): jar novo `nc`,
    `req nc UI-LOGIN-03-e --data-urlencode "name=Next $S" --data-urlencode "email=next.$S@exemplo.test" --data-urlencode 'password=senha1234' --data-urlencode 'next=/?veio=cadastro' "$WEB/cadastro"`
    → **aceito** e `loc UI-LOGIN-03-e` → `/?veio=cadastro`
  - `f`: `req vis UI-LOGIN-03-f "$WEB/cadastro?next=%2Forganizador"` → `200` e `campo UI-LOGIN-03-f next` →
    `/organizador`
- evidência esperada: `.h`/`.html` de cada requisição e a saída de `loc` e `campo`

#### `UI-LOGOUT-01` — logout encerra a sessão: o mesmo cookie não acessa mais página protegida
- dado: jar novo `orga`;
  `req orga UI-LOGOUT-01-0 --data-urlencode 'email=org.a@catraca.test' --data-urlencode 'password=organizador-a-123' "$WEB/entrar"`
  → **aceito**; `echo "export TA=$(tok orga)" >> "$W/env.sh"`; `req orga UI-LOGOUT-01-1 "$WEB/organizador"` → `200`
- quando: `req orga UI-LOGOUT-01-a -X POST "$WEB/sair"`
- então:
  - status `3xx`; `tok orga` vazio (o servidor apagou ou expirou o cookie: `hdr UI-LOGOUT-01-a Set-Cookie`
    tem uma linha `catraca_session=` com valor vazio, `Max-Age=0` ou `Expires` passado)
  - `psql_q "select count(*) from sessions where id = '$(sha "$TA")'"` → `0`
  - o token antigo reenviado à mão (jar novo `crua`):
    `req crua UI-LOGOUT-01-b -H "Cookie: catraca_session=$TA" "$WEB/organizador"` → **guard de visitante**
    (`302`, `locpath` `/entrar`, `nextof` `/organizador`)
  - `req orga UI-LOGOUT-01-c "$WEB/"` → `200`; `navtem UI-LOGOUT-01-c "$(attr href /entrar)"` ≥ 1 e
    `navtem UI-LOGOUT-01-c "$(attr action /sair)"` → `0`
  - sem sessão: `req vis UI-LOGOUT-01-d -X POST "$WEB/sair"` → `3xx`, sem `5xx`
  - participante: jar novo `par`,
    `req par UI-LOGOUT-01-e --data-urlencode 'email=participante@catraca.test' --data-urlencode 'password=participante-123' "$WEB/entrar"`
    → **aceito**; `echo "export TP=$(tok par)" >> "$W/env.sh"`;
    `req par UI-LOGOUT-01-f "$WEB/organizador"` → `403` (sessão reconhecida);
    `req par UI-LOGOUT-01-g -X POST "$WEB/sair"` → `3xx`;
    jar novo `crua2`, `req crua2 UI-LOGOUT-01-h -H "Cookie: catraca_session=$TP" "$WEB/organizador"` →
    **guard de visitante** (a sessão deixou de ser reconhecida);
    `psql_q "select count(*) from sessions where id = '$(sha "$TP")'"` → `0`
- evidência esperada: `.h`/`.html` de cada requisição e as consultas

#### `UI-SESSAO-01` — cookie `catraca_session` com os atributos da arquitetura; banco guarda só o sha256; 7 dias
- dado: jar novo `ses`
- quando: `req ses UI-SESSAO-01-a --data-urlencode 'email=org.b@catraca.test' --data-urlencode 'password=organizador-b-123' "$WEB/entrar"`;
  `echo "export TS=$(tok ses)" >> "$W/env.sh"`
- então:
  - **aceito**; a linha de `hdr UI-SESSAO-01-a Set-Cookie` que começa por `catraca_session=` contém (sem
    distinção de maiúsculas) `HttpOnly`, `SameSite=Lax` e `Path=/`, e não contém `Secure`
  - validade de 7 dias no cookie (`Max-Age` 604800, ou, sem `Max-Age`, `Expires` a 7 dias ± 10 min do `Date`):
    `node -e 'const [sc,dt]=process.argv.slice(1);const m=/max-age=(\d+)/i.exec(sc);const e=/expires=([^;]+)/i.exec(sc);const ok=m?Math.abs(+m[1]-604800)<=600:!!e&&Math.abs((Date.parse(e[1])-Date.parse(dt))/1000-604800)<=600;console.log(ok?"validade ok":"validade FALHOU")' -- "$(hdr UI-SESSAO-01-a Set-Cookie | grep '^catraca_session=')" "$(hdr UI-SESSAO-01-a Date)"`
    → `validade ok`
  - `TS` tem pelo menos 43 caracteres (`printf %s "$TS" | wc -c`)
  - só o hash no banco: `psql_q "select count(*) from sessions where id = '$(sha "$TS")'"` → `1` e
    `psql_q "select count(*) from sessions where id = '$TS'"` → `0`
  - validade de 7 dias no banco:
    `psql_q "select extract(epoch from (expires_at - now()))::int between 604200 and 605400 from sessions where id = '$(sha "$TS")'"` → `t`
  - o valor guardado no banco não serve de cookie: jar novo `h`,
    `req h UI-SESSAO-01-b -H "Cookie: catraca_session=$(sha "$TS")" "$WEB/organizador"` → **guard de visitante**
  - cookie inventado: jar novo `h2`, `req h2 UI-SESSAO-01-c -H 'Cookie: catraca_session=nao-existe' "$WEB/organizador"` → **guard de visitante**
  - sessão expirada vira visitante:
    `psql_q "update sessions set expires_at = now() - interval '1 minute' where id = '$(sha "$TS")'"`;
    `req ses UI-SESSAO-01-d "$WEB/organizador"` → **guard de visitante**
- evidência esperada: `.h` das requisições, saída do `node -e`, comprimento do token, consultas

#### `UI-NAV-01` — navegação conforme o papel, em páginas sempre dinâmicas
- dado: jar novo `vis`; jar novo `par` com login `participante@catraca.test` / `participante-123` (**aceito**);
  jar novo `orga` com login `org.a@catraca.test` / `organizador-a-123` (**aceito**)
- quando: `req <persona> UI-NAV-01-<persona> "$WEB/"` para as três personas
- então:
  - as três com `200` e `hdr … Cache-Control` contendo `no-store`
  - `vis`: `navtem` com `$(attr href /entrar)` ≥ 1 e `$(attr href /cadastro)` ≥ 1; com `$(attr action /sair)`,
    `$(attr href /organizador)` e `$(attr href /meus-ingressos)` → `0`
  - `par`: `navx` contém `Participante`; `navtem` com `$(attr href /meus-ingressos)` ≥ 1 e `$(attr action /sair)`
    ≥ 1; com `$(attr href /organizador)`, `$(attr href /entrar)` e `$(attr href /cadastro)` → `0`
  - `orga`: `navx` contém `Organizador A`; `navtem` com `$(attr href /organizador)` ≥ 1 e `$(attr action /sair)`
    ≥ 1; com `$(attr href /meus-ingressos)`, `$(attr href /entrar)` e `$(attr href /cadastro)` → `0`
  - `req vis UI-NAV-01-cad "$WEB/cadastro"` e `req vis UI-NAV-01-ent "$WEB/entrar"` → `200`, `Cache-Control`
    contendo `no-store`, `Content-Type` começando com `text/html`; em `/cadastro`, `tem` com `$(attr name name)`,
    `$(attr name email)` e `$(attr name password)` ≥ 1; em `/entrar`, `$(attr name email)` e
    `$(attr name password)` ≥ 1
  - `req orga UI-NAV-01-org "$WEB/organizador"` → `Cache-Control` contendo `no-store`
- evidência esperada: `.h`/`.html` de cada requisição e a saída de cada `navx`

#### `UI-ACESSO-01` — visitante que abre `/organizador` é levado ao login (R13)
- dado: jar novo `vis`
- quando: `req vis UI-ACESSO-01-a "$WEB/organizador"`
- então:
  - status `302`; `locpath UI-ACESSO-01-a` → `/entrar`; `nextof UI-ACESSO-01-a` → `/organizador`;
    `has UI-ACESSO-01-a 'Organizador'` → `0` (nenhum dado da área)
  - com query: `req vis UI-ACESSO-01-b "$WEB/organizador?x=1"` → `302`, `nextof UI-ACESSO-01-b` →
    `/organizador?x=1`
  - seguindo o redirecionamento: `seguir vis UI-ACESSO-01-a UI-ACESSO-01-c` → `200`, `campo UI-ACESSO-01-c next`
    → `/organizador`
  - concluindo o login com esse `next` (persona nova `acc`, jar novo):
    `req acc UI-ACESSO-01-d --data-urlencode 'email=org.a@catraca.test' --data-urlencode 'password=organizador-a-123' --data-urlencode 'next=/organizador' "$WEB/entrar"`
    → **aceito**, `loc UI-ACESSO-01-d` → `/organizador`; `seguir acc UI-ACESSO-01-d UI-ACESSO-01-e` → `200`
    sem `Acesso restrito a organizadores`
- evidência esperada: `.h`/`.html` de cada requisição e a saída de `locpath`, `nextof` e `campo`
- regras: R13 (visitante não acessa a área de organizador)

#### `UI-ACESSO-02` — participante recebe "Acesso restrito a organizadores" (R13)
- dado: jar novo `par`;
  `req par UI-ACESSO-02-0 --data-urlencode 'email=participante@catraca.test' --data-urlencode 'password=participante-123' "$WEB/entrar"`
  → **aceito**
- quando: `req par UI-ACESSO-02-a "$WEB/organizador"`
- então:
  - status `403`; `Content-Type` começando com `text/html`;
    `has UI-ACESSO-02-a 'Acesso restrito a organizadores'` ≥ 1
  - `navx UI-ACESSO-02-a` contém `Participante` e `navtem UI-ACESSO-02-a "$(attr action /sair)"` ≥ 1 (a sessão
    continua reconhecida, só o acesso é negado); `navtem UI-ACESSO-02-a "$(attr href /organizador)"` → `0`
  - participante criado pela interface tem o mesmo resultado: jar novo `novo`,
    `req novo UI-ACESSO-02-1 --data-urlencode "name=Novo $S" --data-urlencode "email=novo.$S@exemplo.test" --data-urlencode 'password=senha1234' "$WEB/cadastro"`
    → **aceito**; `req novo UI-ACESSO-02-b "$WEB/organizador"` → `403` com `Acesso restrito a organizadores`
- evidência esperada: `.h`/`.html` das requisições (screenshot opcional da página 403)
- regras: R13 (participante não acessa a área de organizador)

#### `UI-ACESSO-03` — organizador da seed entra em `/organizador` (R13)
- dado: jars novos `orga` e `orgb`; login de cada um com as credenciais do README (**aceito**)
- quando: `req orga UI-ACESSO-03-a "$WEB/organizador"` e `req orgb UI-ACESSO-03-b "$WEB/organizador"`
- então:
  - os dois com status `200` e `has … 'Acesso restrito a organizadores'` → `0`
  - `navx UI-ACESSO-03-a` contém `Organizador A` e `navtem UI-ACESSO-03-a "$(attr href /organizador)"` ≥ 1;
    `navx UI-ACESSO-03-b` contém `Organizador B` e `navtem UI-ACESSO-03-b "$(attr href /organizador)"` ≥ 1
- evidência esperada: `.h`/`.html` das requisições (screenshot opcional)
- regras: R13 (a área de organizador é só de organizador)

## E2E
**Modo de verificação:** comandos do harness por `bg` + `espera`, com limite contado de `T0_*`, e login por
`curl`, na ordem descrita.

#### `E2E-SEED-01` — contas da seed entram depois de down + up e de rodar a seed de novo (CX-01)
- dado: ambiente de pé
- quando:
  1. `bg down npm run down`; `espera down 60` → `exit=0`
  2. `bg up2 npm run up`; `espera up2 180` → `exit=0`; atualizar o `env.sh`:
     `grep -E '^(WEB|API|PROJECT|KEY)=' "$EV/_up2.txt" | sed 's/^/export /' >> "$W/env.sh"`
  3. `bg seed1 npm run seed`; `espera seed1 30`; depois `bg seed2 npm run seed`; `espera seed2 30`
  4. estragar as contas no banco: `psql_q "update users set password_hash = 'x' where email = 'participante@catraca.test'"`
     e `psql_q "update users set role = 'participant', name = 'x' where email = 'org.b@catraca.test'"`; depois
     `bg seed3 npm run seed`; `espera seed3 30`
  5. para cada conta do README (jars novos `e2a`, `e2b`, `e2p`):
     `req <persona> E2E-SEED-01-<persona> --data-urlencode 'email=<e-mail>' --data-urlencode 'password=<senha>' "$WEB/entrar"`
- então:
  - cada `espera` dos passos 1 a 4 imprime `exit=0` com `dur` dentro do limite (retorno 0)
  - `psql_q "select count(*), count(distinct email) from users"` depois do passo 4 → `3|3` (banco novo, sem
    contas duplicadas)
  - passo 5: as três **aceitas**
  - `req e2a E2E-SEED-01-e2a-p "$WEB/organizador"` → `200`; `req e2b E2E-SEED-01-e2b-p "$WEB/organizador"` →
    `200` com `Organizador B` na `navx` (papel e nome restaurados pela seed);
    `req e2p E2E-SEED-01-e2p-p "$WEB/organizador"` → `403` com `Acesso restrito a organizadores`
  - `psql_q "select count(*) from users where role = 'organizer'"` → `2`
- evidência esperada: `_down.txt`, `_up2.txt`, `_seed1.txt` a `_seed3.txt`, a saída de cada `espera`, as
  consultas e os `.h`/`.html` dos logins em `E2E-SEED-01.txt`
