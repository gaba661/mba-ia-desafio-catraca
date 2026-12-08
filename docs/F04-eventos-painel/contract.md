# Contrato: F04 Eventos do organizador e painel

> Não se edita depois de avaliado. Mudou o comportamento prometido: nova versão do contrato e nova avaliação.

## Pré-requisitos
- **Sessão de shell (cada chamada de Bash começa em shell novo):** no início da avaliação, `W=$(mktemp -d)`
  (fora do repositório) e um arquivo `"$W/env.sh"` com `export W="$W" RAIZ=<raiz do repositório> EV=<pasta de
  evidências> TMPD="$W"`. **Todo item e toda chamada começam com** `. <caminho literal>/env.sh && cd "$RAIZ"`.
  Todo valor descoberto durante a avaliação (`WEB`, `API`, `PROJECT`, `KEY`, `S`, ids, `T_*`, `T0_*`) vai para o
  `env.sh` com `salva NOME valor` (ou `export` + `>> "$W/env.sh"`); nunca fica só numa variável do shell.
- **Sufixo único** (para não depender do estado do banco): `echo "export S=$(date +%s)" >> "$W/env.sh"` uma vez,
  no início. Todo nome e local de evento criado por este contrato contém `$S`; toda consulta ao banco filtra pelos
  ids ou nomes criados no próprio item.
- **Funções de apoio** (POSIX `sh`; valem em bash e zsh, Linux e macOS). Acrescentar ao `env.sh` uma vez,
  literalmente; o bloco começa na coluna 0 (o `EOF` final não pode ter recuo):

```sh
cat >> "$W/env.sh" <<'EOF'
# lim <s> <comando…>: limite real de tempo; mata o comando depois de <s> s (retorno ≠ 0) e anota em $EV/_limites.txt.
lim() { _ls=$1; shift; "$@" & _lp=$!; ( sleep "$_ls"; kill "$_lp" 2>/dev/null && echo "LIMITE ${_ls}s: $*" >> "$EV/_limites.txt" ) </dev/null >/dev/null 2>&1 & _lw=$!; wait "$_lp"; _lr=$?; kill "$_lw" 2>/dev/null; return $_lr; }
# salva <NOME> <valor>: exporta e grava no env.sh; recusa (retorno 1, "VALOR INVÁLIDO") valor vazio, "ausente…", com quebra de linha ou aspas simples.
salva() { _sv=$2; case "$_sv" in ''|ausente*|*\'*) echo "VALOR INVÁLIDO para $1: '$_sv'"; return 1;; esac; if [ "$(printf '%s' "$_sv" | wc -l)" -gt 0 ]; then echo "VALOR INVÁLIDO para $1 (várias linhas)"; return 1; fi; eval "export $1=\$_sv"; printf "export %s='%s'\n" "$1" "$_sv" >> "$W/env.sh"; }
# marca: T_REF = agora, gravado no env.sh (usar imediatamente antes da ação de referência).
marca() { salva T_REF "$(date +%s)"; }
psql_q() { lim 30 docker compose exec -T -e PGOPTIONS='-c statement_timeout=30000' db psql -U catraca -d catraca -tA -c "$1"; }
# req <persona> <base> <args do curl…>: cookie jar da persona; cabeçalhos em $EV/<base>.h, corpo em $EV/<base>.html (apagados antes);
# imprime o status; sem resposta imprime "SEM-RESPOSTA" e retorna 1. Nunca segue redirecionamento.
req() { _rp=$1; _rb=$2; shift 2; rm -f "$EV/$_rb.h" "$EV/$_rb.html"; curl -s --max-time 10 -c "$TMPD/$_rp.jar" -b "$TMPD/$_rp.jar" -D "$EV/$_rb.h" -o "$EV/$_rb.html" "$@"; _rs=$(tr -d '\r' < "$EV/$_rb.h" 2>/dev/null | awk 'NR==1{print $2}'); if [ -z "$_rs" ]; then echo "SEM-RESPOSTA"; return 1; fi; touch "$EV/$_rb.html"; echo "$_rs"; }
# vreq <base> <args…>: visitante, sempre com jar novo.
vreq() { rm -f "$TMPD/vis.jar"; req vis "$@"; }
hdr() { tr -d '\r' < "$EV/$1.h" | grep -i "^$2:" | sed 's/^[^:]*: *//'; }
loc() { _l=$(hdr "$1" Location | head -n 1); case "$_l" in "$WEB"*) _l=${_l#"$WEB"};; esac; printf '%s\n' "$_l"; }
locpath() { loc "$1" | sed 's/[?#].*$//'; }
seguir() { req "$1" "$3" "$WEB$(loc "$2")"; }
st() { tr -d '\r' < "$EV/$1.h" | awk 'NR==1{print $2}'; }
attr() { echo "$1=[\"']$2[\"']"; }
has() { grep -F -c -- "$2" "$EV/$1.html"; }
tem() { grep -E -c -- "$2" "$EV/$1.html"; }
campo() { node -e 'const fs=require("fs");const h=fs.readFileSync(process.argv[1],"utf8");const n=process.argv[2];const dec=s=>s.replace(/&#x([0-9a-f]+);/gi,(_,x)=>String.fromCodePoint(parseInt(x,16))).replace(/&#(\d+);/g,(_,d)=>String.fromCodePoint(+d)).replace(/&quot;/g,"\"").replace(/&apos;/g,"\x27").replace(/&lt;/g,"<").replace(/&gt;/g,">").replace(/&amp;/g,"&");for(const t of h.match(/<input\b[^>]*>/gi)||[]){const a={};for(const m of t.matchAll(/([a-zA-Z-]+)\s*=\s*("([^"]*)"|\x27([^\x27]*)\x27|([^\s>]+))/g))a[m[1].toLowerCase()]=m[3]??m[4]??m[5];if(a.name===n){console.log(dec(a.value??""));process.exit(0)}}console.log("(sem campo)")' -- "$EV/$1.html" "$2"; }
# volta <base> <campo> <valor>: "volta-ok" se o <input name="<campo>"> da resposta traz exatamente <valor>; senão "NAO-VOLTOU: <valor achado>".
volta() { _vv=$(campo "$1" "$2"); if [ "$_vv" = "$3" ]; then echo "volta-ok $2"; else echo "NAO-VOLTOU $2: $_vv"; fi; }
novas() { _nr=$1; _nl=$2; shift 2; node -e 'const fs=require("fs");const txt=f=>fs.readFileSync(f,"utf8").replace(/<(script|style)\b[\s\S]*?<\/\1>/gi," ").split(/<[^>]*>/).map(s=>s.replace(/\s+/g," ").trim()).filter(Boolean);const [limpo,resp,...ign]=process.argv.slice(1);const L=new Set(txt(limpo));for(const t of txt(resp))if(!L.has(t)&&!ign.some(v=>v&&t.includes(v)))console.log(t)' -- "$EV/$_nl.html" "$EV/$_nr.html" "$@"; }
# bg <nome> <comando…>: apaga $EV/_<nome>.txt, grava T0_<nome> e só então lança em segundo plano; o arquivo termina com "exit=N fim=<epoch>".
bg() { _bn=$1; shift; rm -f "$EV/_$_bn.txt"; _bt=$(date +%s); eval "export T0_$_bn=$_bt"; echo "export T0_$_bn=$_bt" >> "$W/env.sh"; nohup sh -c '"$@" > "$0" 2>&1; echo "exit=$? fim=$(date +%s)" >> "$0"' "$EV/_$_bn.txt" "$@" >/dev/null 2>&1 & }
# espera <nome> <limite s>: consulta a cada 2 s; "exit=N dur=Ns" (retorno 0 se dentro do limite), "LIMITE" (retorno 1) ou, depois
# de 90 s nesta chamada, "ainda rodando" (retorno 2: chamar de novo; o limite continua contado de T0_<nome>).
espera() { _en=$1; _el=$2; eval "_e0=\$T0_$_en"; _ec=$(date +%s); _ef="$EV/_$_en.txt"; while ! grep -q '^exit=' "$_ef" 2>/dev/null; do _nw=$(date +%s); if [ $((_nw - _e0)) -ge "$_el" ]; then echo "LIMITE $_en ${_el}s"; return 1; fi; if [ $((_nw - _ec)) -ge 90 ]; then echo "ainda rodando $_en"; return 2; fi; sleep 2; done; _ex=$(sed -n 's/^exit=\([0-9]*\).*/\1/p' "$_ef"); _fi=$(sed -n 's/^exit=[0-9]* fim=\([0-9]*\).*/\1/p' "$_ef"); echo "exit=$_ex dur=$((_fi - _e0))s"; [ $((_fi - _e0)) -le "$_el" ]; }
jget() { node -pe 'String(JSON.parse(require("fs").readFileSync(0,"utf8"))[process.argv[1]])' -- "$1"; }
# fx_event <args do fixture>: imprime o id do evento criado; sem id, "FIXTURE-FALHOU" e retorno 1.
fx_event() { _fx=$(lim 30 npm run -s fixture -- event "$@" | tail -n 1 | jget id 2>/dev/null); case "$_fx" in evt_*) printf '%s\n' "$_fx";; *) echo "FIXTURE-FALHOU"; return 1;; esac; }
post_raw() { rm -f "$TMPD/r.json"; _pc=$(curl -s --max-time 10 -o "$TMPD/r.json" -w '%{http_code}' -X POST "$API/api/partner/events/$1/purchases" -H "X-Api-Key: $KEY" -H "Content-Type: application/json" --data-binary "$2"); if [ -s "$TMPD/r.json" ]; then echo "$_pc $(cat "$TMPD/r.json")"; else echo "$_pc"; fi; }
buy() { post_raw "$1" "{\"buyerEmail\":\"$2\",\"cardNumber\":\"$3\"}"; }
tkt() { curl -s --max-time 10 -H "X-Api-Key: $KEY" "$API/api/partner/tickets/$1"; }
tkt_status() { tkt "$1" | jget status; }
listing() { curl -s --max-time 10 -H "X-Api-Key: $KEY" "$API/api/partner/events"; }
seats() { listing | node -pe 'const a=JSON.parse(require("fs").readFileSync(0,"utf8")); const e=a.find(x=>x.id===process.argv[1]); e ? String(e.availableSeats) : "ausente"' -- "$1"; }
# item <id>: o objeto do evento na listagem da API, serializado, ou "ausente". idnome <nome>: id do único evento com esse nome na listagem.
item() { listing | node -pe 'const a=JSON.parse(require("fs").readFileSync(0,"utf8")); const e=a.find(x=>x.id===process.argv[1]); e ? JSON.stringify(e) : "ausente"' -- "$1"; }
idnome() { listing | node -pe 'const a=JSON.parse(require("fs").readFileSync(0,"utf8")).filter(x=>x.name===process.argv[1]); a.length===1 ? a[0].id : "ausente("+a.length+")"' -- "$1"; }
# el: segundos desde T_REF; T_REF vazio ou não numérico → "T_REF INVÁLIDO" e retorno 1 (ate, wait_status e espera_painel param junto).
el() { case "$T_REF" in ''|*[!0-9]*) echo "T_REF INVÁLIDO: '$T_REF'" >&2; return 1;; esac; echo $(( $(date +%s) - T_REF )); }
ate() { el >/dev/null || return 1; while [ "$(el)" -lt "$1" ]; do sleep 1; done; }
wait_status() { el >/dev/null || return 1; while :; do _ws=$(tkt_status "$1"); _we=$(el); if [ "$_ws" = "$2" ]; then echo "$1 status=$_ws t=${_we}s"; return 0; fi; if [ "$_we" -ge "$3" ]; then echo "$1 status=$_ws t=${_we}s ESTOUROU"; return 1; fi; sleep 1; done; }
# entrar <persona> <email> <senha>: login com jar novo; imprime o status (aceito = 3xx).
entrar() { rm -f "$TMPD/$1.jar"; req "$1" "_entrar-$1" --data-urlencode "email=$2" --data-urlencode "password=$3" "$WEB/entrar"; }
# dia <n> [HH:MM]: data local de São Paulo (UTC-3) daqui a <n> dias (n pode ser negativo) → "AAAA-MM-DDTHH:MM" (padrão 21:00).
dia() { node -e 'const d=new Date(Date.now()-3*36e5+Number(process.argv[1])*864e5);console.log(d.toISOString().slice(0,10)+"T"+process.argv[2])' -- "$1" "${2:-21:00}"; }
# hora <h>: instante local de São Paulo daqui a <h> horas (h pode ser negativo) → "AAAA-MM-DDTHH:MM".
hora() { node -e 'const d=new Date(Date.now()-3*36e5+Number(process.argv[1])*36e5);console.log(d.toISOString().slice(0,16))' -- "$1"; }
# criar <persona> <base> <nome> <startsAt> <local> <lotação> <preço> [args extras do curl…]: POST de criação; imprime o status.
criar() { _c1=$1; _c2=$2; _c3=$3; _c4=$4; _c5=$5; _c6=$6; _c7=$7; shift 7; req "$_c1" "$_c2" --data-urlencode "name=$_c3" --data-urlencode "startsAt=$_c4" --data-urlencode "venue=$_c5" --data-urlencode "capacity=$_c6" --data-urlencode "price=$_c7" "$@" "$WEB/organizador/eventos/novo"; }
# editar <persona> <base> <id> <nome> <startsAt> <local> <lotação> <preço>: POST direto de edição (sem passar pela página).
editar() { req "$1" "$2" --data-urlencode "name=$4" --data-urlencode "startsAt=$5" --data-urlencode "venue=$6" --data-urlencode "capacity=$7" --data-urlencode "price=$8" "$WEB/organizador/eventos/$3/editar"; }
gest() { req "$1" "$2" "$WEB/organizador/eventos/$3"; }
# evid <nome>: id do único evento com esse nome no banco; nenhum ou mais de um → "ausente(N)".
evid() { _ei=$(psql_q "select string_agg(id, ' ') from events where name = '$1'"); case "$_ei" in evt_*' '*|'') echo "ausente($_ei)";; *) printf '%s\n' "$_ei";; esac; }
# fpost <persona> <base> <base-da-página> <action> [campo=valor…]: envia o formulário <form action="<action>"> da página salva, como o navegador
# (campos e valores da página, trocando os informados); "SEM-FORM" e retorno 3 se a página não tem esse formulário. Imprime o status.
fpost() { _fp=$1; _fb=$2; _fg=$3; _fa=$4; shift 4; node -e 'const fs=require("fs");const [f,act,out,...ov]=process.argv.slice(1);const h=fs.readFileSync(f,"utf8");const dec=s=>s.replace(/&#x([0-9a-f]+);/gi,(_,x)=>String.fromCodePoint(parseInt(x,16))).replace(/&#(\d+);/g,(_,d)=>String.fromCodePoint(+d)).replace(/&quot;/g,"\"").replace(/&apos;/g,"\x27").replace(/&lt;/g,"<").replace(/&gt;/g,">").replace(/&amp;/g,"&");const at=t=>{const a={};for(const m of t.matchAll(/([a-zA-Z_:-]+)\s*=\s*("([^"]*)"|\x27([^\x27]*)\x27|([^\s>]+))/g))a[m[1].toLowerCase()]=dec(m[3]??m[4]??m[5]);return a};const path=s=>{const u=new URL(s,"http://h.invalid/");return u.pathname+u.search};let form=null;for(const m of h.matchAll(/<form\b([^>]*)>([\s\S]*?)<\/form>/gi)){if(path(at(m[1]).action??"")===act){form=m[2];break}}if(form===null){process.exit(3)}const p=new URLSearchParams();for(const m of form.matchAll(/<input\b[^>]*>/gi)){const a=at(m[0]);const ty=(a.type||"text").toLowerCase();if(!a.name||["submit","button","image","reset","file"].includes(ty))continue;if((ty==="checkbox"||ty==="radio")&&!/\schecked\b/i.test(m[0]))continue;p.append(a.name,a.value??"")}for(const m of form.matchAll(/<textarea\b([^>]*)>([\s\S]*?)<\/textarea>/gi)){const a=at(m[1]);if(a.name)p.append(a.name,dec(m[2]))}for(const m of form.matchAll(/<select\b([^>]*)>([\s\S]*?)<\/select>/gi)){const a=at(m[1]);if(!a.name)continue;const os=[...m[2].matchAll(/<option\b([^>]*)>([^<]*)/gi)];const o=os.find(x=>/\sselected\b/i.test(x[1]))??os[0];if(o)p.append(a.name,at(o[1]).value??dec(o[2]).trim())}for(const kv of ov){const i=kv.indexOf("=");p.set(kv.slice(0,i),kv.slice(i+1))}fs.writeFileSync(out,p.toString())' -- "$EV/$_fg.html" "$_fa" "$EV/$_fb.corpo" "$@" || { echo "SEM-FORM"; return 3; }; req "$_fp" "$_fb" -H 'Content-Type: application/x-www-form-urlencoded' --data-binary @"$EV/$_fb.corpo" "$WEB$_fa"; }
# painel <base>: "Confirmados=…|Pendentes=…|Check-ins=…|Vagas disponíveis=…|Receita=…|Estornados=…" lido do texto visível da página
# (valor = texto logo depois do rótulo, ou depois de "Rótulo:"); AUSENTE/AMBIGUO se o rótulo não aparece exatamente uma vez.
# Espaço não separável: &nbsp;, &#160;, &#xa0; e o caractere U+00A0 viram todos U+00A0 e não se confundem com o espaço comum;
# como a spec fixa `R$ 350,00` com U+0020, uma Receita com espaço não separável não bate com o esperado.
painel() { node -e 'const fs=require("fs");const h=fs.readFileSync(process.argv[1],"utf8");const NB=String.fromCharCode(160);const dec=s=>s.replace(/&nbsp;/gi,NB).replace(/&#x([0-9a-f]+);/gi,(_,x)=>String.fromCodePoint(parseInt(x,16))).replace(/&#(\d+);/g,(_,d)=>String.fromCodePoint(+d)).replace(/&quot;/g,"\"").replace(/&apos;/g,"\x27").replace(/&lt;/g,"<").replace(/&gt;/g,">").replace(/&amp;/g,"&");const tk=h.replace(/<(script|style)\b[\s\S]*?<\/\1>/gi," ").split(/<[^>]*>/).map(s=>dec(s).replace(/[ \t\r\n]+/g," ").trim()).filter(Boolean);const val=new RegExp("^:?[ "+NB+"]*(R\\$[ "+NB+"]?[0-9.,]+|[0-9]+)$");console.log(["Confirmados","Pendentes","Check-ins","Vagas disponíveis","Receita","Estornados"].map(l=>{const ix=[];tk.forEach((t,i)=>{if(t===l||t===l+":"||(t.startsWith(l)&&val.test(t.slice(l.length))))ix.push(i)});if(ix.length!==1)return l+"="+(ix.length?"AMBIGUO":"AUSENTE");const r=tk[ix[0]].slice(l.length).replace(/^:/,"").replace(/^ +| +$/g,"");return l+"="+(r||tk[ix[0]+1]||"")}).join("|"))' -- "$EV/$1.html"; }
# espera_painel <persona> <base> <evento> <esperado> <limite>: GET da página de gestão a cada 1 s até o painel ser <esperado> ou passar <limite> s de T_REF.
espera_painel() { el >/dev/null || return 1; while :; do req "$1" "$2" "$WEB/organizador/eventos/$3" >/dev/null; _pv=$(painel "$2"); _pe=$(el); if [ "$_pv" = "$4" ]; then echo "painel ok t=${_pe}s"; return 0; fi; if [ "$_pe" -ge "$5" ]; then echo "painel=$_pv t=${_pe}s ESTOUROU"; return 1; fi; sleep 1; done; }
# snap <id>: retrato completo da linha do evento (com updated_at), para rejeições. snapr <id>: o mesmo sem updated_at, para reenvios
# (publicar o já publicado, cancelar o já cancelado). tsnap <id>: ingressos do evento (id:status).
snap() { psql_q "select name||'|'||venue||'|'||to_char(starts_at at time zone 'America/Sao_Paulo','YYYY-MM-DD\"T\"HH24:MI')||'|'||capacity||'|'||price_cents||'|'||status||'|'||occupied||'|'||coalesce(published_at::text,'-')||'|'||coalesce(cancelled_at::text,'-')||'|'||updated_at::text from events where id = '$1'"; }
snapr() { psql_q "select name||'|'||venue||'|'||to_char(starts_at at time zone 'America/Sao_Paulo','YYYY-MM-DD\"T\"HH24:MI')||'|'||capacity||'|'||price_cents||'|'||status||'|'||occupied||'|'||coalesce(published_at::text,'-')||'|'||coalesce(cancelled_at::text,'-') from events where id = '$1'"; }
tsnap() { psql_q "select coalesce(string_agg(id||':'||status, ',' order by id),'-') from tickets where event_id = '$1'"; }
# mesma <base1> <id1> <base2> <id2>: mesmo status e mesmo corpo, depois de apagar o id pedido de cada corpo.
mesma() { _m1=$(st "$1"); _m2=$(st "$3"); sed "s/$2//g" "$EV/$1.html" > "$TMPD/m1.html"; sed "s/$4//g" "$EV/$3.html" > "$TMPD/m2.html"; if [ -n "$_m1" ] && [ "$_m1" = "$_m2" ] && cmp -s "$TMPD/m1.html" "$TMPD/m2.html"; then echo "iguais status=$_m1"; else echo "DIFERENTES status=$_m1/$_m2"; fi; }
# semdados <base> <texto…>: quantas linhas do corpo contêm cada texto literal (esperado 0 para todos).
semdados() { _sb=$1; shift; for _st in "$@"; do printf '%s => %s\n' "$_st" "$(grep -F -c -- "$_st" "$EV/$_sb.html")"; done; }
# fim_item <ID>: "sem-limite" se nenhum lim estourou; senão "LIMITE-ESTOUROU" (o item reprova) e o arquivo vira $EV/_limites-<ID>.txt.
fim_item() { if [ -e "$EV/_limites.txt" ]; then mv "$EV/_limites.txt" "$EV/_limites-$1.txt"; echo "LIMITE-ESTOUROU $1"; return 1; fi; echo "sem-limite $1"; }
EOF
```

- **Datas e ids:** uma vez, no início: `salva D30 "$(dia 30)"`, `salva D35 "$(dia 35)"` (mês seguinte) e
  `salva D40 "$(dia 40 20:00)"`; datas passadas: `salva ONTEM "$ONTEM"` e `salva HA2 "$HA2"` (duas horas antes do
  início da avaliação, horário de São Paulo). Todo id de ingresso ou código citado entre parênteses depois de uma compra (`TB`,
  `CD`, `T5`…) é gravado logo depois dela: `salva TB "$(jget ticketId < "$TMPD/r.json")"`,
  `salva CD "$(jget code < "$TMPD/r.json")"`. Ids de evento também vão por `salva`.
- **Personas e sessões:** `orga` (Organizador A), `orgb` (Organizador B), `par` (Participante), com as credenciais do
  README (seção Credenciais): uma vez, depois do `up`, `entrar orga org.a@catraca.test organizador-a-123`,
  `entrar orgb org.b@catraca.test organizador-b-123`, `entrar par participante@catraca.test participante-123` →
  cada um `3xx`. Os itens reusam esses jars (sessão de 7 dias). O visitante usa sempre `vreq` (jar novo, nunca
  faz login).
- **Campos do formulário de evento** (os mesmos na criação e na edição; ver `spec.md`, seção 5): `name`,
  `startsAt` (`AAAA-MM-DDTHH:MM`, horário de São Paulo), `venue`, `capacity`, `price` (reais). Rotas:
  `GET`/`POST /organizador/eventos/novo`, `GET /organizador/eventos/<id>` (página de gestão, caminho do PRD),
  `POST /organizador/eventos/<id>/editar`, `…/publicar`, `…/cancelar`.
- **Critérios comuns** (valem para todos os itens):
  - **aceito** (criar, editar, publicar, cancelar): status `2xx` ou `3xx`; o efeito descrito no item aparece no
    banco; se `3xx`, `seguir` leva a uma página `200`. O `Location` exato não é avaliado.
  - **rejeitado com mensagem** (sempre em evento do próprio organizador logado): status `200` ou `4xx` **exceto**
    `401`, `403` e `404` (nunca `3xx` nem `5xx`: a rejeição não pode ser confundida com guard nem com
    "não encontrado"); o banco não muda (consulta do item); `novas <resposta> <página limpa> [valores digitados…]`
    imprime pelo menos uma linha; e os valores digitados voltam no formulário: `volta <resposta> <campo> <valor>`
    → `volta-ok` para cada campo que o item enviou diferente da página (spec, seção 3, "Erro de POST": a página de
    erro devolve os valores como digitados). O texto da mensagem não é avaliado (o PRD não fixa).
  - **sem efeito** (POST direto que precisa ser rejeitado: evento cancelado, evento de outro organizador): status
    qualquer, exceto `5xx`; o retrato completo (`snap`, com `updated_at`, e `tsnap`) fica idêntico.
  - **reenvio sem efeito** (publicar o já publicado, cancelar o já cancelado): status qualquer, exceto `5xx`;
    `snapr` (retrato sem `updated_at`) e `tsnap` ficam idênticos.
  - **fim de item:** todo item termina com `fim_item <ID>` → `sem-limite <ID>`; `LIMITE-ESTOUROU` reprova o item
    (algum `lim` matou um comando dele).
  - **não encontrado** (R13): `mesma <resposta> <id pedido> <resposta para evt_aaaaaaaaaaaa> evt_aaaaaaaaaaaa`
    (a mesma requisição, pela mesma persona, com um id que não existe) → `iguais status=4xx`; e `semdados` com os
    dados do evento → todos `0`. (A spec fixa `404` e `Evento não encontrado`; o critério é a igualdade.)
  - **guard de participante**: status `4xx` (a F02 fixa `403`) e `has <base> 'Acesso restrito a organizadores'` ≥ 1
    (AC-F02-06).
  - **guard de visitante**: status `3xx` e `locpath <base>` = `/entrar` (AC-F02-06).
- **Serviços:** Docker com Compose v2; `bg up npm run up` na raiz e `espera up 600` (repetir, cada vez numa chamada
  nova, enquanto retornar 2). Das linhas impressas: `grep -E '^(WEB|API|PROJECT|KEY)=' "$EV/_up.txt" | sed 's/^/export /' >> "$W/env.sh"`.
  Nunca supor porta; `$WEB` e `$API` são o mesmo endereço.
- **Estado:** contas e chave da seed; eventos criados pelo próprio item pela interface (`criar`, `fpost`) ou pelo
  fixture da F01 (`fx_event --organizer <email> …`), nunca reaproveitados de outro item. Cartões do brief:
  `4000000000000001` (aprovado, 2–5 s), `4000000000000002` (recusado, 2–5 s), `4000000000000003` (aprovado,
  30–40 s), `4000000000000004` (recusado, 30–40 s). Compras sempre pela API (a vitrine é da F05).
- **Configuração:** atrasos padrão do gateway (sem `GATEWAY_DELAY_SCALE` no ambiente do produto).
- **Limites de tempo:** todo comando tem limite real; passou = `REPROVADO`. `curl` sempre com `--max-time 10`
  (dentro das funções); `psql_q` e `fx_event` 30 s (`lim`); `npm run up` 600 s na primeira subida e `npm run gates`
  900 s, sempre por `bg` + `espera`. Cada chamada de `espera` dura no máximo ~90 s e devolve `ainda rodando`
  (retorno 2) para ser chamada de novo; assim nenhuma chamada de Bash passa do timeout padrão da ferramenta
  (120 s). Chamadas com `ate 45` duram menos de 100 s. Esperas de produto: `marca` (grava `T_REF` no `env.sh`) **imediatamente antes** da
  ação de referência (compra ou POST), consultas a cada 1 s (`wait_status`, `espera_painel`).
- **Ordem sugerida:** `UI-*`, `E2E-PUB-01`, `E2E-DONO-01`, `E2E-PAINEL-01` a `03`, `E2E-LOT-01`, `E2E-LOT-02`,
  `E2E-CANC-01` e, por último e sozinho, `GATE-F04-01`.
- **Ferramentas:** `curl`, `awk`, `grep`, `sed` (sem `-i`), `cmp`, `sort`, `uniq`, `seq`, `xargs`, Node ≥ 22.
  `playwright-cli` opcional para screenshot da página de gestão (evidência adicional; o veredito vem do status,
  do HTML, da API e do banco).

## Gates
- `npm run gates` — código 0, com a contagem de testes de cada suíte na saída e as suítes da F04 nomeadas (ver
  `GATE-F04-01`).

#### `GATE-F04-01` — gates verdes com as suítes da F04 (regras do formulário, área de organizador, painel, lotação concorrente)
- dado: `git diff --quiet HEAD -- src tests && echo sem-alteracoes` → `sem-alteracoes` e
  `git status --porcelain -- src tests` → vazio (nada modificado nem fora do git em `src/` e `tests/`); nenhum outro
  item com limite de tempo em execução
- quando: `bg gates npm run gates` e `espera gates 900` (repetir, cada vez numa chamada nova, enquanto retornar 2)
- então:
  - `exit=0` e `dur` ≤ 900 s; a saída contém `<== gate unit: ok`, `<== gate integration: ok`,
    `<== gate concurrency: ok`; `grep -E 'Tests .*failed' "$EV/_gates.txt"` → nada
  - as quatro suítes da F04, com os nomes de arquivo fixados no `plan.md` e na `spec.md` (seção 7), cada uma com
    N ≥ 1 testes (linha do vitest `|projeto| <arquivo> (N tests)`):
    - `grep -E '\|unit\| tests/unit/event-rules\.test\.ts \([1-9][0-9]* tests?\)' "$EV/_gates.txt"` → ao menos 1 linha
    - `grep -E '\|integration\| tests/integration/organizer-events\.test\.ts \([1-9][0-9]* tests?\)' "$EV/_gates.txt"` → ao menos 1 linha
    - `grep -E '\|integration\| tests/integration/dashboard\.test\.ts \([1-9][0-9]* tests?\)' "$EV/_gates.txt"` → ao menos 1 linha
    - `grep -E '\|concurrency\| tests/concurrency/capacity-edit\.test\.ts \([1-9][0-9]* tests?\)' "$EV/_gates.txt"` → ao menos 1 linha
  - depois, `lim 30 docker ps -a --filter label=com.docker.compose.project=$PROJECT-gates -q` → vazio
- evidência esperada: `_gates.txt` e a saída dos `grep` e do `docker ps` em `GATE-F04-01.txt`; por último `fim_item GATE-F04-01` → `sem-limite GATE-F04-01`
- regras: R03, R13

## Mapa de cobertura
| Critério (ID do PRD + texto) | Itens |
|---|---|
| AC-F04-01 O organizador cria evento com nome, data e hora, local, lotação (inteiro ≥ 1) e preço em reais (> 0); valores fora disso são rejeitados com mensagem (R01). | `UI-EVT-01`, `UI-EVT-03`, `UI-EDIT-02` |
| AC-F04-02 Data de início no passado é rejeitada ao criar e ao editar (R01). | `UI-EVT-02`, `UI-EDIT-01` |
| AC-F04-03 Todo evento nasce como rascunho; publicar o torna vendável (R02). | `UI-EVT-01`, `UI-PUB-01`, `E2E-PUB-01` |
| AC-F04-04 Cada evento tem página de gestão com URL própria, com edição, publicação, cancelamento e painel (R04). | `UI-GEST-01`, `UI-PUB-01`, `UI-EDIT-01`, `UI-CANC-01`, `UI-PAINEL-01` |
| AC-F04-05 Reduzir a lotação abaixo das vagas ocupadas é rejeitado; aumentar é aceito (R03). | `UI-EDIT-02`, `UI-EDIT-03`, `E2E-LOT-01` |
| AC-F04-06 Mudança de preço vale só para compras feitas depois dela (R03). | `E2E-PAINEL-02` |
| AC-F04-07 O painel mostra Confirmados, Pendentes, Check-ins, Vagas disponíveis, Receita e Estornados conforme as definições de R12; em evento cancelado, Vagas disponíveis é 0 (R12). | `UI-PAINEL-01`, `E2E-PAINEL-01`, `E2E-PAINEL-02`, `E2E-PAINEL-03`, `UI-CANC-01`, `E2E-CANC-01` |
| AC-F04-08 O organizador cancela um evento publicado; o cancelamento é irreversível (R11). | `UI-CANC-01`, `E2E-CANC-01` |
| AC-F04-09 Evento cancelado não pode ser editado nem republicado, nem por requisição direta (R11). | `UI-CANC-02`, `E2E-CANC-01` |
| AC-F04-10 A lista da área de organizador mostra só os eventos do organizador logado (R13). | `UI-LISTA-01`, `UI-DONO-01` |
| CX-03 Com as sessões da F02: o organizador B não vê o evento de A na lista, e a URL de gestão de A não exibe nome, números nem ingressos para B, para o participante da seed nem para visitante; POST de edição, publicação e cancelamento de B no evento de A não altera nada (R13). | `UI-DONO-01`, `UI-DONO-02`, `E2E-DONO-01` |
| CX-04 Evento criado pelo organizador não aparece em `GET /api/partner/events` enquanto rascunho; publicado, aparece com `availableSeats` igual à lotação e `priceCents` igual ao preço (R02). | `E2E-PUB-01`, `UI-PUB-01` |
| CX-05 Compras feitas pela API em evento do organizador contam no painel (Confirmados, Pendentes, Vagas disponíveis); a Receita soma o preço vigente em cada compra após uma mudança de preço; reduzir a lotação abaixo das vagas ocupadas por essas compras é rejeitado (R03, R12). | `E2E-PAINEL-01`, `E2E-PAINEL-02`, `E2E-PAINEL-03`, `E2E-LOT-01` |
| CX-06 Cancelar pela página de gestão um evento com um ingresso confirmado e um pendente (cartão lento) comprados pela API: em até 10 s a API mostra `refunded` e `cancelled`, o evento sai da listagem, compra responde `404 event_not_available`; aos 45 s o pendente continua `cancelled`; painel: Confirmados 0, Pendentes 0, Vagas disponíveis 0, Receita R$ 0,00, Estornados 1 (R11, R12). | `E2E-CANC-01` |
| Provê (PRD, F04): isolamento por dono e lotação atômica (UPDATE condicional) cobertos pelas suítes automatizadas; `E2E-LOT-02` é só prova de invariante na borda (nunca ocupadas acima da lotação), não comprova o aceite da edição (R03, R13) | `GATE-F04-01`, `E2E-LOT-02` |

Passos do Fluxo do avaliador exercitados aqui (com compras pela API no lugar da vitrine): 2 e 4
(`E2E-PUB-01`), 3 (`UI-EVT-02`), 9 (`E2E-PAINEL-02`), 11 (`UI-DONO-01`, `UI-DONO-02`, `E2E-DONO-01`), 12 a 14
(`E2E-CANC-01`) e o painel do 15 (`E2E-PAINEL-03`).

## UI
**Modo de verificação:** `curl` com cookie jar por persona (`req`, `vreq`, `criar`, `editar`, `fpost`),
conferindo status, trechos do HTML (`has`, `tem`, `campo`, `novas`, `painel`, `semdados`), a API de parceiros
(`seats`, `item`, `buy`) e o banco (`psql_q`, `snap`, `tsnap`).

#### `UI-EVT-01` — criação válida nasce rascunho do organizador logado, nos três formatos de preço
- dado: sessão `orga`; `req orga UI-EVT-01-0 "$WEB/organizador/eventos/novo"` → `200`, e
  na página: `tem UI-EVT-01-0 "$(attr action /organizador/eventos/novo)"` ≥ 1 e `tem` com `$(attr name name)`,
  `$(attr name startsAt)`, `$(attr name venue)`, `$(attr name capacity)`, `$(attr name price)` ≥ 1 cada
- quando: cada criação isolada:
  - `a`: `criar orga UI-EVT-01-a "EVT1a $S" "$D30" "Bar do Teste $S" 2 100`
  - `b`: `criar orga UI-EVT-01-b "EVT1b $S" "$D30" "Bar do Teste $S" 2 '100,00'`
  - `c`: `criar orga UI-EVT-01-c "EVT1c $S" "$D30" "Bar do Teste $S" 2 '100.00'`
  - `d` (campos forjados): `criar orga UI-EVT-01-d "EVT1d $S" "$D30" "Bar do Teste $S" 2 '100,00' --data-urlencode status=published --data-urlencode "organizerId=$(psql_q "select id from users where email = 'org.b@catraca.test'")" --data-urlencode "organizer_id=$(psql_q "select id from users where email = 'org.b@catraca.test'")"`
  - `e` (mínimos): `criar orga UI-EVT-01-e "EVT1e $S" "$D30" "Bar do Teste $S" 1 '0,01'`
- então:
  - as cinco **aceitas**; `seguir orga UI-EVT-01-a UI-EVT-01-a2` → `200` com `has UI-EVT-01-a2 "EVT1a $S"` ≥ 1
  - `psql_q "select e.name||'|'||u.email||'|'||e.status||'|'||e.capacity||'|'||e.price_cents||'|'||e.occupied||'|'||to_char(e.starts_at at time zone 'America/Sao_Paulo','YYYY-MM-DD\"T\"HH24:MI')||'|'||(e.published_at is null) from events e join users u on u.id = e.organizer_id where e.name like 'EVT1_ $S' order by e.name"`
    → exatamente cinco linhas: `EVT1a <S>|org.a@catraca.test|draft|2|10000|0|<D30>|t`, o mesmo para `EVT1b`, `EVT1c`
    e `EVT1d`, e `EVT1e <S>|org.a@catraca.test|draft|1|1|0|<D30>|t`
  - rascunho não está à venda: para o id de cada um (`evid "EVT1a $S"` …), `seats <id>` → `ausente`; e
    `buy "$(evid "EVT1a $S")" x@example.com 4000000000000001` → `404 {"error":"event_not_available"}`
  - `req orga UI-EVT-01-l "$WEB/organizador"` → `200` e `has UI-EVT-01-l "EVT1<x> $S"` ≥ 1 para `a` a `e`
- evidência esperada: `.h`/`.html` das requisições, saída da consulta, de `seats` e de `buy` em `UI-EVT-01.txt`; por último `fim_item UI-EVT-01` → `sem-limite UI-EVT-01`
- regras: R01, R02, R13 (dono vem da sessão)

#### `UI-EVT-02` — data de ontem é rejeitada ao criar (passo 3)
- dado: sessão `orga`; página limpa `req orga UI-EVT-02-0 "$WEB/organizador/eventos/novo"` → `200`
- quando: `criar orga UI-EVT-02-a "EVT2a $S" "$ONTEM" "Local EVT2 $S" 2 '100,00'` (ontem, 21:00)
- então:
  - `a` **rejeitado com mensagem**: `novas UI-EVT-02-a UI-EVT-02-0 "EVT2a $S" "Local EVT2 $S"` ≥ 1 linha;
    `volta UI-EVT-02-a startsAt "$ONTEM"` e `volta UI-EVT-02-a name "EVT2a $S"` → `volta-ok`
  - `b`: `criar orga UI-EVT-02-b "EVT2b $S" "$HA2" "Local EVT2 $S" 2 '100,00'` (duas horas atrás, horário de
    São Paulo) → **rejeitado com mensagem** (mesmo `novas`, com `EVT2b $S`; `volta UI-EVT-02-b startsAt "$HA2"` →
    `volta-ok`)
  - `psql_q "select count(*) from events where name in ('EVT2a $S','EVT2b $S')"` → `0`
  - controle: `criar orga UI-EVT-02-c "EVT2c $S" "$(dia 1)" "Local EVT2 $S" 2 '100,00'` → **aceito** e
    `psql_q "select status from events where name = 'EVT2c $S'"` → `draft`
- evidência esperada: `.h`/`.html` das três tentativas, saída de `novas` e das consultas; por último `fim_item UI-EVT-02` → `sem-limite UI-EVT-02`
- regras: R01

#### `UI-EVT-03` — lotação, preço, nome, local e data inválidos são rejeitados com mensagem
- dado: sessão `orga`; página limpa
  `req orga UI-EVT-03-0 "$WEB/organizador/eventos/novo"` → `200`
- quando: cada tentativa isolada, `criar orga UI-EVT-03-<k> "<nome>" "<startsAt>" "<local>" "<lotação>" "<preço>"`,
  com nome `EVT3<k> $S`, startsAt `$D30`, local `Local EVT3 $S`, lotação `2` e preço `100,00`, trocando só:
  - lotação: `a` `0`; `b` `-1`; `c` `1.5`; `d` `abc`; `e` vazia
  - preço: `f` `0`; `g` `0,00`; `h` `-10`; `i` `abc`; `j` vazio; `k` `10,999` (mais de 2 decimais: `spec.md`,
    seção 3, linha "Preço", "até 2 decimais", e seção 7)
  - `l` nome `   ` (só espaços: `spec.md`, seção 4, `validateEventForm`, "`trim` em tudo; nome e local 1–200
    caracteres"); `m` local vazio; `n` startsAt vazio; `o` startsAt `amanhã`
- então:
  - as quinze **rejeitadas com mensagem**: `novas UI-EVT-03-<k> UI-EVT-03-0 "EVT3<k> $S" "Local EVT3 $S"` ≥ 1 linha
    cada; e o valor trocado volta como digitado: `volta UI-EVT-03-<k> <campo trocado> "<valor trocado>"` → `volta-ok`
    (ex.: `volta UI-EVT-03-c capacity 1.5`, `volta UI-EVT-03-l name "   "`, `volta UI-EVT-03-e capacity ""`)
  - `psql_q "select count(*) from events where name like 'EVT3% $S' or venue = 'Local EVT3 $S'"` → `0`
- evidência esperada: `.h`/`.html` das quinze tentativas, saída de `novas` e a contagem; por último `fim_item UI-EVT-03` → `sem-limite UI-EVT-03`
- regras: R01

#### `UI-GEST-01` — cada evento tem página de gestão própria com edição, publicação/cancelamento e painel
- dado: sessão `orga`;
  `criar orga UI-GEST-01-c "GEST-D $S" "$D30" "Sala D $S" 4 '100,00'` → **aceito**; `salva GD "$(evid "GEST-D $S")"`;
  `salva GP "$(fx_event --organizer org.a@catraca.test --capacity 6 --price-cents 2500 --status published --name "GEST-P $S" --venue "Sala P $S" --starts-at "$D40:00-03:00")"`
- quando: `gest orga UI-GEST-01-d "$GD"` e `gest orga UI-GEST-01-p "$GP"`
- então:
  - as duas `200`; `hdr … Cache-Control` contém `no-store`; `hdr … Content-Type` começa com `text/html`
  - `UI-GEST-01-d` tem `GEST-D $S` e `Sala D $S` e não tem `GEST-P $S`; `UI-GEST-01-p` tem `GEST-P $S` e
    `Sala P $S` e não tem `GEST-D $S` (`has`)
  - edição: `tem UI-GEST-01-d "$(attr action /organizador/eventos/$GD/editar)"` ≥ 1; `campo UI-GEST-01-d name` →
    `GEST-D $S`; `campo … venue` → `Sala D $S`; `campo … capacity` → `4`;
    `campo UI-GEST-01-d price | grep -Ec '^100([.,]00?)?$'` → `1`;
    `campo UI-GEST-01-d startsAt | grep -Fc "$D30"` → `1`; em `UI-GEST-01-p`: ação de editar com `$GP`,
    `capacity` `6`, `price` casando `^25([.,]00?)?$`, `startsAt` contendo `$D40`
  - publicação e cancelamento conforme o status: `tem UI-GEST-01-d "$(attr action /organizador/eventos/$GD/publicar)"`
    ≥ 1 e `… /cancelar` → `0`; `tem UI-GEST-01-p "$(attr action /organizador/eventos/$GP/cancelar)"` ≥ 1 e
    `… /publicar` → `0`
  - painel nas duas: `painel UI-GEST-01-d` e `painel UI-GEST-01-p` sem `AUSENTE` nem `AMBIGUO` (os seis rótulos
    do brief, cada um uma vez)
- evidência esperada: `.h`/`.html` das duas páginas, saída de `campo`, `tem` e `painel` (screenshot opcional); por último `fim_item UI-GEST-01` → `sem-limite UI-GEST-01`
- regras: R04, R12

#### `UI-PUB-01` — publicar pela página de gestão torna o evento vendável
- dado: sessão `orga`; `criar orga UI-PUB-01-c "PUB1 $S" "$D30" "Palco $S" 3 '100.00'` → **aceito**;
  `salva P1 "$(evid "PUB1 $S")"`; `gest orga UI-PUB-01-0 "$P1"` → `200`; `seats "$P1"` → `ausente`
- quando: `fpost orga UI-PUB-01-a UI-PUB-01-0 "/organizador/eventos/$P1/publicar"`
- então:
  - **aceito** (não imprime `SEM-FORM`); `psql_q "select status, published_at is not null from events where id = '$P1'"`
    → `published|t`
  - `item "$P1"` → exatamente `{"id":"<P1>","name":"PUB1 <S>","startsAt":"<D30>:00-03:00","priceCents":10000,"availableSeats":3}`
  - `gest orga UI-PUB-01-b "$P1"`: ação `…/$P1/cancelar` ≥ 1, `…/$P1/publicar` → `0`, `…/$P1/editar` ≥ 1
  - publicar de novo: `snapr "$P1" > "$TMPD/p1.snapr"`; `tsnap "$P1" > "$TMPD/p1.tsnap"`;
    `req orga UI-PUB-01-c2 -X POST "$WEB/organizador/eventos/$P1/publicar"` → **reenvio sem efeito** (`snapr` e `tsnap`
    idênticos: continua `published`, mesmo `published_at`)
  - vendável: `buy "$P1" pub@example.com 4000000000000001` → começa com `202`
- evidência esperada: `.h`/`.html` e `.corpo`, saídas de `item`, `buy` e das consultas; por último `fim_item UI-PUB-01` → `sem-limite UI-PUB-01`
- regras: R02, R04

#### `UI-EDIT-01` — editar com data passada é rejeitado (inclusive sem mudar a data); edição válida é aceita
- dado: sessão `orga`; `criar orga UI-EDIT-01-c "ED1 $S" "$D30" "Teatro $S" 4 '40,00'` → **aceito**;
  `salva E1D "$(evid "ED1 $S")"`; `gest orga UI-EDIT-01-0 "$E1D"` → `200`; `snap "$E1D" > "$TMPD/ed1.snap"`
- quando: `fpost orga UI-EDIT-01-a UI-EDIT-01-0 "/organizador/eventos/$E1D/editar" "startsAt=$ONTEM"`
- então:
  - `a` **rejeitado com mensagem** (`novas UI-EDIT-01-a UI-EDIT-01-0 "ED1 $S" "Teatro $S"`;
    `volta UI-EDIT-01-a startsAt "$ONTEM"`);
    `snap "$E1D" | cmp -s - "$TMPD/ed1.snap" && echo igual` → `igual`
  - `b`: `fpost orga UI-EDIT-01-b UI-EDIT-01-0 "/organizador/eventos/$E1D/editar" "startsAt=$HA2"` →
    **rejeitado com mensagem** (`volta UI-EDIT-01-b startsAt "$HA2"`); `snap` igual
  - `c` (válida): `salva D12 "$(dia 12 19:30)"`;
    `fpost orga UI-EDIT-01-c UI-EDIT-01-0 "/organizador/eventos/$E1D/editar" "name=ED1 novo $S" "venue=Outro local $S" "startsAt=$D12" capacity=6 price=45.50`
    → **aceito**; `psql_q "select name||'|'||venue||'|'||to_char(starts_at at time zone 'America/Sao_Paulo','YYYY-MM-DD\"T\"HH24:MI')||'|'||capacity||'|'||price_cents||'|'||status from events where id = '$E1D'"`
    → `ED1 novo <S>|Outro local <S>|<D12>|6|4550|draft`; `gest orga UI-EDIT-01-c2 "$E1D"` tem `ED1 novo $S`
  - `d` (data que passou, campo não mexido): `psql_q "update events set starts_at = now() - interval '1 day' where id = '$E1D'"`;
    `gest orga UI-EDIT-01-d0 "$E1D"`; `snap "$E1D" > "$TMPD/ed1d.snap"`;
    `fpost orga UI-EDIT-01-d UI-EDIT-01-d0 "/organizador/eventos/$E1D/editar" "name=ED1 outro $S"` →
    **rejeitado com mensagem** (`novas UI-EDIT-01-d UI-EDIT-01-d0 "ED1 outro $S" "ED1 novo $S" "Outro local $S"`;
    `volta UI-EDIT-01-d name "ED1 outro $S"`);
    `snap` igual a `ed1d.snap`
- evidência esperada: `.h`/`.html`/`.corpo` das tentativas, saída de `novas`, `cmp` e consultas; por último `fim_item UI-EDIT-01` → `sem-limite UI-EDIT-01`
- regras: R01, R04

#### `UI-EDIT-02` — reduzir a lotação abaixo das vagas ocupadas (pendente + confirmado) é rejeitado inteiro
- dado: sessão `orga`;
  `salva E2D "$(fx_event --organizer org.a@catraca.test --capacity 3 --price-cents 4000 --status published --name "ED2 $S")"`;
  `marca`; `buy "$E2D" e2a@example.com 4000000000000003` (`202`, pendente até ≥ 30 s);
  `buy "$E2D" e2b@example.com 4000000000000001` (`202`, `TB` = `ticketId`); `wait_status "$TB" confirmed 10` → sem
  `ESTOUROU`; `psql_q "select occupied from events where id = '$E2D'"` → `2`; `gest orga UI-EDIT-02-0 "$E2D"`;
  `snap "$E2D" > "$TMPD/ed2.snap"` (tudo na mesma chamada)
- quando: na mesma chamada, com `el` < 29:
  `fpost orga UI-EDIT-02-a UI-EDIT-02-0 "/organizador/eventos/$E2D/editar" capacity=1 "name=ED2 mudou $S"`
- então:
  - **rejeitado com mensagem** (`novas UI-EDIT-02-a UI-EDIT-02-0 "ED2 mudou $S"`; `volta UI-EDIT-02-a capacity 1` e
    `volta UI-EDIT-02-a name "ED2 mudou $S"`); `snap` igual a `ed2.snap`
    (lotação `3` e nome `ED2 $S`: nada da edição foi gravado)
  - `seats "$E2D"` → `1`
  - `b`: `fpost orga UI-EDIT-02-b UI-EDIT-02-0 "/organizador/eventos/$E2D/editar" capacity=0` → **rejeitado com
    mensagem** (`volta UI-EDIT-02-b capacity 0`); `snap` igual
  - `el` impresso antes de `a` < 29 (o ingresso de `0003` ainda pendente)
- evidência esperada: saídas de `buy`, `wait_status`, `.h`/`.html`/`.corpo`, `novas`, `seats` e consultas; por último `fim_item UI-EDIT-02` → `sem-limite UI-EDIT-02`
- regras: R03, R05

#### `UI-EDIT-03` — aumentar a lotação é aceito e reabre a venda; reduzir até as ocupadas também
- dado: sessão `orga`;
  `salva E3D "$(fx_event --organizer org.a@catraca.test --capacity 2 --price-cents 1000 --status published --name "ED3 $S")"`;
  `marca`; duas compras `buy "$E3D" e3<n>@example.com 4000000000000001` → `202`; `wait_status` das duas
  `confirmed 10`; `buy "$E3D" e3x@example.com 4000000000000001` → `409 {"error":"sold_out"}`;
  `gest orga UI-EDIT-03-0 "$E3D"`
- quando: `fpost orga UI-EDIT-03-a UI-EDIT-03-0 "/organizador/eventos/$E3D/editar" capacity=4`
- então:
  - **aceito**; `psql_q "select capacity, occupied from events where id = '$E3D'"` → `4|2`; `seats "$E3D"` → `2`
  - `buy "$E3D" e3y@example.com 4000000000000001` → começa com `202`
  - reduzir até as ocupadas: `gest orga UI-EDIT-03-b0 "$E3D"`;
    `fpost orga UI-EDIT-03-b UI-EDIT-03-b0 "/organizador/eventos/$E3D/editar" capacity=3` → **aceito**;
    `seats "$E3D"` → `0`; `buy "$E3D" e3z@example.com 4000000000000001` → `409 {"error":"sold_out"}`
  - rascunho sem ingressos: `salva E3R "$(fx_event --organizer org.a@catraca.test --capacity 5 --price-cents 1000 --status draft --name "ED3r $S")"`;
    `gest orga UI-EDIT-03-c0 "$E3R"`; `fpost orga UI-EDIT-03-c UI-EDIT-03-c0 "/organizador/eventos/$E3R/editar" capacity=1`
    → **aceito**; `psql_q "select capacity from events where id = '$E3R'"` → `1`
- evidência esperada: saídas de `buy`, `seats`, `.h`/`.html`/`.corpo` e consultas; por último `fim_item UI-EDIT-03` → `sem-limite UI-EDIT-03`
- regras: R03

#### `UI-PAINEL-01` — painel de evento novo: zeros, Vagas disponíveis = lotação; cancelado = 0
- dado: sessão `orga`; `criar orga UI-PAINEL-01-c "PAI1 $S" "$D30" "Galpão $S" 7 '12,34'` → **aceito**;
  `salva PA "$(evid "PAI1 $S")"`;
  `salva PC "$(fx_event --organizer org.a@catraca.test --capacity 4 --price-cents 1000 --status cancelled --name "PAI1c $S")"`
- quando: `gest orga UI-PAINEL-01-a "$PA"`
- então:
  - `painel UI-PAINEL-01-a` → exatamente `Confirmados=0|Pendentes=0|Check-ins=0|Vagas disponíveis=7|Receita=R$ 0,00|Estornados=0`
  - publicado: `fpost orga UI-PAINEL-01-p UI-PAINEL-01-a "/organizador/eventos/$PA/publicar"` → **aceito**;
    `gest orga UI-PAINEL-01-b "$PA"`; `painel UI-PAINEL-01-b` → o mesmo texto
  - cancelado: `gest orga UI-PAINEL-01-c2 "$PC"` → `200`; `painel UI-PAINEL-01-c2` →
    `Confirmados=0|Pendentes=0|Check-ins=0|Vagas disponíveis=0|Receita=R$ 0,00|Estornados=0`
- evidência esperada: `.html` das três páginas e saída de `painel`; por último `fim_item UI-PAINEL-01` → `sem-limite UI-PAINEL-01`
- regras: R04, R05, R12

#### `UI-CANC-01` — cancelar evento publicado pela página de gestão
- dado: sessão `orga`;
  `salva C1E "$(fx_event --organizer org.a@catraca.test --capacity 3 --price-cents 2000 --status published --name "CANC1 $S")"`;
  `gest orga UI-CANC-01-0 "$C1E"` → `200`, com ação `…/$C1E/cancelar` ≥ 1; `seats "$C1E"` → `3`
- quando: `fpost orga UI-CANC-01-a UI-CANC-01-0 "/organizador/eventos/$C1E/cancelar"`
- então:
  - **aceito**; `psql_q "select status, cancelled_at is not null, occupied from events where id = '$C1E'"` →
    `cancelled|t|0`
  - `seats "$C1E"` → `ausente`; `buy "$C1E" c1@example.com 4000000000000001` → `404 {"error":"event_not_available"}`
  - `gest orga UI-CANC-01-b "$C1E"` → `200`; ações `…/$C1E/editar`, `…/$C1E/publicar`, `…/$C1E/cancelar` → `0`
    cada; `tem UI-CANC-01-b "$(attr name capacity)"` → `0`; `painel UI-CANC-01-b` →
    `Confirmados=0|Pendentes=0|Check-ins=0|Vagas disponíveis=0|Receita=R$ 0,00|Estornados=0`
  - irreversível: `snapr "$C1E" > "$TMPD/c1.snapr"`; `tsnap "$C1E" > "$TMPD/c1.tsnap"`;
    `req orga UI-CANC-01-c -X POST "$WEB/organizador/eventos/$C1E/cancelar"` → **reenvio sem efeito** (mesmo `cancelled_at`)
- evidência esperada: `.h`/`.html` das requisições, saídas de `seats`, `buy`, `painel` e consultas; por último `fim_item UI-CANC-01` → `sem-limite UI-CANC-01`
- regras: R04, R11, R12

#### `UI-CANC-02` — evento cancelado não pode ser editado nem republicado, nem por POST direto
- dado: sessão `orga`;
  `salva C2E "$(fx_event --organizer org.a@catraca.test --capacity 3 --price-cents 2000 --status published --name "CANC2 $S")"`;
  `marca`; `buy "$C2E" c2@example.com 4000000000000001` → `202` (`TC2`); `wait_status "$TC2" confirmed 10`;
  `req orga UI-CANC-02-0 -X POST "$WEB/organizador/eventos/$C2E/cancelar"` → **aceito**
  (`psql_q "select status from events where id = '$C2E'"` → `cancelled`);
  `salva C2F "$(fx_event --organizer org.a@catraca.test --capacity 3 --price-cents 2000 --status cancelled --name "CANC2f $S")"`;
  `snap "$C2E" > "$TMPD/c2e.snap"`; `tsnap "$C2E" > "$TMPD/c2e.tsnap"`; `snap "$C2F" > "$TMPD/c2f.snap"`
- quando: para `<id>` em `$C2E` e `$C2F`:
  `editar orga UI-CANC-02-e-<id> <id> "Volta $S" "$D30" "Volta $S" 10 '99,00'` e
  `req orga UI-CANC-02-p-<id> -X POST "$WEB/organizador/eventos/<id>/publicar"`
- então:
  - as quatro **sem efeito**: status não `5xx`; `snap` de cada evento idêntico ao retrato (`cmp`); `tsnap "$C2E"`
    idêntico (o ingresso continua `refunded`)
  - `seats` dos dois → `ausente`; `buy <id> c2x@example.com 4000000000000001` → `404 {"error":"event_not_available"}`
    para os dois
  - `gest orga UI-CANC-02-g "$C2E"` → `200`, sem ação `…/editar` nem `…/publicar` e sem `$(attr name startsAt)`,
    `$(attr name capacity)`, `$(attr name price)` (`tem` → `0`)
- evidência esperada: `.h`/`.html` das requisições, saídas de `cmp`, `seats` e `buy`; por último `fim_item UI-CANC-02` → `sem-limite UI-CANC-02`
- regras: R11

#### `UI-LISTA-01` — a lista de `/organizador` mostra só os eventos do organizador logado
- dado: `salva LAD "$(fx_event --organizer org.a@catraca.test --capacity 2 --price-cents 1000 --status draft --name "LA-d $S")"`,
  `LAP` (`--status published`, `--name "LA-p $S"`), `LAC` (`--status cancelled`, `--name "LA-c $S"`), todos de A;
  `salva LB "$(fx_event --organizer org.b@catraca.test --capacity 2 --price-cents 1000 --status published --name "LB $S")"`
- quando: `req orga UI-LISTA-01-a "$WEB/organizador"`
- então:
  - `200`; `has` com `LA-d $S`, `LA-p $S` e `LA-c $S` ≥ 1 cada; `tem UI-LISTA-01-a "$(attr href /organizador/eventos/$LAD)"`
    ≥ 1, o mesmo para `$LAP` e `$LAC`; `tem UI-LISTA-01-a "$(attr href /organizador/eventos/novo)"` ≥ 1
  - nada de B: `semdados UI-LISTA-01-a "LB $S" "$LB"` → `0` e `0`
  - todo link de gestão da página é de evento de A:
    `grep -oE '/organizador/eventos/evt_[a-z2-7]{12}' "$EV/UI-LISTA-01-a.html" | sed 's#.*/##' | sort -u > "$TMPD/lista.ids"`;
    `psql_q "select count(*) from events e join users u on u.id = e.organizer_id where u.email <> 'org.a@catraca.test' and e.id = any(string_to_array('$(tr '\n' ',' < "$TMPD/lista.ids")', ','))"`
    → `0`
- evidência esperada: `.html` da lista, `lista.ids`, saída de `semdados` e da consulta; por último `fim_item UI-LISTA-01` → `sem-limite UI-LISTA-01`
- regras: R13

#### `UI-DONO-01` — B não vê na lista o evento de A, e A não vê o de B
- dado: sessões `orga` e `orgb`; `criar orga UI-DONO-01-ca "DONOa $S" "$D30" "Casa A $S" 2 '100,00'` → **aceito**;
  `criar orgb UI-DONO-01-cb "DONOb $S" "$D30" "Casa B $S" 2 '100,00'` → **aceito**;
  `salva DA "$(evid "DONOa $S")"`; `salva DB "$(evid "DONOb $S")"`
- quando: `req orgb UI-DONO-01-b "$WEB/organizador"` e `req orga UI-DONO-01-a "$WEB/organizador"`
- então:
  - as duas `200`; `UI-DONO-01-b`: `has … "DONOb $S"` ≥ 1 e `semdados UI-DONO-01-b "DONOa $S" "Casa A $S" "$DA"` →
    todos `0`; `UI-DONO-01-a`: `has … "DONOa $S"` ≥ 1 e `semdados UI-DONO-01-a "DONOb $S" "Casa B $S" "$DB"` →
    todos `0`
  - `psql_q "select u.email from events e join users u on u.id = e.organizer_id where e.id in ('$DA','$DB') order by e.name"`
    → `org.a@catraca.test` e `org.b@catraca.test`
- evidência esperada: `.html` das duas listas e saída de `semdados`; por último `fim_item UI-DONO-01` → `sem-limite UI-DONO-01`
- regras: R13

#### `UI-DONO-02` — URL de gestão de A não exibe dados para B, para o participante nem para visitante
- dado: `salva DO "$(fx_event --organizer org.a@catraca.test --capacity 4 --price-cents 12345 --status published --name "DONO $S" --venue "Rua Sigilosa $S")"`;
  `marca`; `buy "$DO" dono@example.com 4000000000000001` → `202` (`TD`, código `CD`);
  `wait_status "$TD" confirmed 10`; controle do dono: `gest orga UI-DONO-02-a "$DO"` → `200`, `has … "DONO $S"`
  ≥ 1 e `painel UI-DONO-02-a` → `Confirmados=1|Pendentes=0|Check-ins=0|Vagas disponíveis=3|Receita=R$ 123,45|Estornados=0`
- quando: `gest orgb UI-DONO-02-b "$DO"`; `gest orgb UI-DONO-02-b0 evt_aaaaaaaaaaaa`; `gest orgb UI-DONO-02-b1 nao-existe`;
  `gest par UI-DONO-02-p "$DO"`; `vreq UI-DONO-02-v "$WEB/organizador/eventos/$DO"`
- então:
  - B: **não encontrado**: `mesma UI-DONO-02-b "$DO" UI-DONO-02-b0 evt_aaaaaaaaaaaa` → `iguais status=4xx` e
    `mesma UI-DONO-02-b "$DO" UI-DONO-02-b1 nao-existe` → `iguais status=4xx`
  - nenhum dado nas três respostas: `semdados <base> "DONO $S" "Rua Sigilosa $S" "123,45" "$CD" Confirmados Pendentes Check-ins "Vagas disponíveis" Receita Estornados`
    → todos `0` para `UI-DONO-02-b`, `UI-DONO-02-p` e `UI-DONO-02-v`; e `tem <base> "$(attr name capacity)"` → `0`
  - participante: **guard de participante**; visitante: **guard de visitante**
- evidência esperada: `.h`/`.html` das cinco requisições, saída de `mesma` e `semdados` (screenshot opcional da
  página vista por B); por último `fim_item UI-DONO-02` → `sem-limite UI-DONO-02`
- regras: R13

## E2E
**Modo de verificação:** cenário com interface do organizador, API de parceiros, painel e banco, na ordem
descrita, com esperas medidas a partir de `T_REF`.

#### `E2E-PUB-01` — rascunho fora da API; publicado aparece com availableSeats e priceCents (CX-04; passos 2 e 4)
- dado: sessão `orga`; `D35` (mês seguinte) dos pré-requisitos
- quando:
  1. `criar orga E2E-PUB-01-c "E1 $S" "$D35" "Clube $S" 2 '100,00'` → **aceito**; `salva PE1 "$(evid "E1 $S")"`
  2. `seats "$PE1"`; `curl -s --max-time 10 -H "X-Api-Key: $KEY" "$API/api/partner/events" > "$EV/E2E-PUB-01-l1.json"`
  3. `gest orga E2E-PUB-01-g "$PE1"`; `fpost orga E2E-PUB-01-p E2E-PUB-01-g "/organizador/eventos/$PE1/publicar"`
  4. `item "$PE1"`
- então:
  - passo 2: `seats` → `ausente`; `grep -F -c "$PE1" "$EV/E2E-PUB-01-l1.json"` → `0`
  - passo 3: **aceito**
  - passo 4: exatamente `{"id":"<PE1>","name":"E1 <S>","startsAt":"<D35>:00-03:00","priceCents":10000,"availableSeats":2}`
  - publicado é vendável pela API: `buy "$PE1" e1@example.com 4000000000000001` → começa com `202`; logo depois
    `seats "$PE1"` → `1`
- evidência esperada: saídas de cada passo em `E2E-PUB-01.txt`, `.h`/`.html`/`.corpo`, `E2E-PUB-01-l1.json`; por último `fim_item E2E-PUB-01` → `sem-limite E2E-PUB-01`
- regras: R02

#### `E2E-DONO-01` — POST de B no evento de A não altera nada; B opera os próprios eventos (CX-03; passo 11)
- dado: `salva XD "$(fx_event --organizer org.a@catraca.test --capacity 3 --price-cents 5000 --status draft --name "XA-d $S")"`;
  `salva XP "$(fx_event --organizer org.a@catraca.test --capacity 3 --price-cents 5000 --status published --name "XA-p $S" --venue "Sala XA $S")"`;
  `marca`; `buy "$XP" xa@example.com 4000000000000001` → `202` (`TX`, código `CX`); `wait_status "$TX" confirmed 10`;
  retratos: `snap "$XD" > "$TMPD/xd.snap"`, `snap "$XP" > "$TMPD/xp.snap"`, `tsnap "$XP" > "$TMPD/xp.tsnap"`;
  `item "$XP" > "$TMPD/xp.item"`
- quando:
  1. B, cada um isolado, no evento de A e no id inexistente `evt_aaaaaaaaaaaa` (mesma persona, mesmo corpo):
     - `editar orgb E2E-DONO-01-e "$XP" "HACK $S" "$D30" "HACK $S" 1 '1,00'` e o mesmo com `evt_aaaaaaaaaaaa` → base `E2E-DONO-01-e0`
     - `editar orgb E2E-DONO-01-i "$XP" "HACK $S" "$D30" "HACK $S" 0 '0'` (corpo inválido) e o mesmo com `evt_aaaaaaaaaaaa` → `E2E-DONO-01-i0`
     - `req orgb E2E-DONO-01-p -X POST "$WEB/organizador/eventos/$XD/publicar"` e com `evt_aaaaaaaaaaaa` → `E2E-DONO-01-p0`
     - `req orgb E2E-DONO-01-c -X POST "$WEB/organizador/eventos/$XP/cancelar"` e com `evt_aaaaaaaaaaaa` → `E2E-DONO-01-c0`
  2. participante (`par`) e visitante (`vreq`): os mesmos três POST (editar `$XP` com corpo válido, publicar `$XD`,
     cancelar `$XP`), bases `E2E-DONO-01-par-<e|p|c>` e `E2E-DONO-01-vis-<e|p|c>`; e a criação, barrada também:
     `req par E2E-DONO-01-par-n0 "$WEB/organizador/eventos/novo"` (GET),
     `criar par E2E-DONO-01-par-n "XPAR $S" "$D30" "Local XPAR $S" 2 '10,00'` (POST),
     `vreq E2E-DONO-01-vis-n0 "$WEB/organizador/eventos/novo"` (GET) e
     `rm -f "$TMPD/vis.jar"; criar vis E2E-DONO-01-vis-n "XVIS $S" "$D30" "Local XVIS $S" 2 '10,00'` (POST)
  3. B cria e publica o próprio evento: `criar orgb E2E-DONO-01-b1 "E2 $S" "$D30" "Bar B $S" 1 '20,00'` →
     **aceito**; `salva XB "$(evid "E2 $S")"`; `gest orgb E2E-DONO-01-b2 "$XB"`;
     `fpost orgb E2E-DONO-01-b3 E2E-DONO-01-b2 "/organizador/eventos/$XB/publicar"` → **aceito**; id pela listagem:
     `salva XBL "$(idnome "E2 $S")"`; `marca`; `buy "$XBL" c3@example.com 4000000000000001` → `202`
     (`TC3`); `wait_status "$TC3" confirmed 10`
  4. A abre o evento de B: `gest orga E2E-DONO-01-a1 "$XB"` e `gest orga E2E-DONO-01-a0 evt_aaaaaaaaaaaa`;
     `req orga E2E-DONO-01-a2 "$WEB/organizador"`
- então:
  - passo 1: `mesma E2E-DONO-01-<k> <id> E2E-DONO-01-<k>0 evt_aaaaaaaaaaaa` → `iguais status=4xx` para `e`, `i`,
    `p` e `c` (com `<id>` = `$XP`, `$XP`, `$XD`, `$XP`); `semdados` dessas quatro respostas com
    `"XA-d $S" "XA-p $S" "Sala XA $S" "$CX" Confirmados Receita` → todos `0`
  - passo 2: as cinco de `par` (`e`, `p`, `c`, `n0`, `n`) → **guard de participante**; as cinco de `vis` (mesmas
    letras) → **guard de visitante**; nenhuma criação gravada:
    `psql_q "select count(*) from events where name in ('XPAR $S','XVIS $S') or venue in ('Local XPAR $S','Local XVIS $S')"`
    → `0`
  - depois dos passos 1 e 2: `snap "$XD"`, `snap "$XP"`, `tsnap "$XP"` idênticos aos retratos (`cmp`);
    `item "$XP"` idêntico a `xp.item`; `seats "$XD"` → `ausente`
  - passo 3: `XBL` = `XB`; `psql_q "select u.email||'|'||e.status||'|'||e.capacity||'|'||e.price_cents from events e join users u on u.id = e.organizer_id where e.id = '$XB'"`
    → `org.b@catraca.test|published|1|2000`; `gest orgb E2E-DONO-01-b4 "$XB"` e `painel E2E-DONO-01-b4` →
    `Confirmados=1|Pendentes=0|Check-ins=0|Vagas disponíveis=0|Receita=R$ 20,00|Estornados=0`
  - passo 4: `mesma E2E-DONO-01-a1 "$XB" E2E-DONO-01-a0 evt_aaaaaaaaaaaa` → `iguais status=4xx`;
    `semdados E2E-DONO-01-a1 "E2 $S" "Bar B $S" "20,00"` e `semdados E2E-DONO-01-a2 "E2 $S" "$XB"` → todos `0`
- evidência esperada: `.h`/`.html` de todas as requisições, saídas de `mesma`, `semdados`, `cmp`, `item` e
  consultas em `E2E-DONO-01.txt`; por último `fim_item E2E-DONO-01` → `sem-limite E2E-DONO-01`
- regras: R13

#### `E2E-PAINEL-01` — compras pela API contam no painel conforme R12, inclusive check-in e pendente que confirma (CX-05)
- dado: sessão `orga`; `criar orga E2E-PAINEL-01-c "PN1 $S" "$D30" "Arena $S" 5 '25,50'` → **aceito**;
  `salva N1 "$(evid "PN1 $S")"`; `gest orga E2E-PAINEL-01-g "$N1"`;
  `fpost orga E2E-PAINEL-01-p E2E-PAINEL-01-g "/organizador/eventos/$N1/publicar"` → **aceito**
- quando (uma chamada): `marca; salva T_N1 "$T_REF"`; `buy "$N1" n1a@example.com 4000000000000003`
  (`NA`), `buy … 4000000000000001` (`NB`), `buy … 4000000000000001` (`NC`), `buy … 4000000000000002` (`ND`), todas
  `202`; `wait_status "$NB" confirmed 10`, `wait_status "$NC" confirmed 10`, `wait_status "$ND" declined 10`;
  `gest orga E2E-PAINEL-01-a "$N1"` com `el` < 29
- então:
  - nenhum `ESTOUROU`; `painel E2E-PAINEL-01-a` →
    `Confirmados=2|Pendentes=1|Check-ins=0|Vagas disponíveis=2|Receita=R$ 51,00|Estornados=0`
  - bate com o banco: `psql_q "select count(*) filter (where status='confirmed')||'|'||count(*) filter (where status='pending')||'|'||count(*) filter (where status='declined') from tickets where event_id = '$N1'"`
    → `2|1|1`; `seats "$N1"` → `2`
  - check-in (gravado pelo banco, como a F06 fará): `psql_q "update tickets set checked_in_at = now() where id = '$NB'"`;
    `gest orga E2E-PAINEL-01-b "$N1"`; `painel` → `Confirmados=2|Pendentes=1|Check-ins=1|Vagas disponíveis=2|Receita=R$ 51,00|Estornados=0`
  - `salva T_REF "$T_N1"`; `ate 45`; `tkt_status "$NA"` → `confirmed`; `gest orga E2E-PAINEL-01-c2 "$N1"`; `painel` →
    `Confirmados=3|Pendentes=0|Check-ins=1|Vagas disponíveis=2|Receita=R$ 76,50|Estornados=0`
- evidência esperada: saídas de `buy`, `wait_status`, `painel` (com `el`), `seats` e consultas; por último `fim_item E2E-PAINEL-01` → `sem-limite E2E-PAINEL-01`
- regras: R05, R12

#### `E2E-PAINEL-02` — passo 9: lotação 1 rejeitada; preço R$ 150,00 e lotação 3 aceitos; Receita R$ 350,00 (CX-05)
- dado: sessão `orga`; `criar orga E2E-PAINEL-02-c "PN2 $S" "$D35" "Clube 2 $S" 2 '100,00'` → **aceito**;
  `salva N2 "$(evid "PN2 $S")"`; `gest orga E2E-PAINEL-02-g "$N2"`;
  `fpost orga E2E-PAINEL-02-p E2E-PAINEL-02-g "/organizador/eventos/$N2/publicar"` → **aceito**;
  compras, cada uma com `marca` logo antes: `buy "$N2" p1@example.com 4000000000000001` (`Q1`) →
  `wait_status "$Q1" confirmed 10`; `buy … 4000000000000002` (`Q2`) → `wait_status "$Q2" declined 10`;
  `buy … 4000000000000001` (`Q3`) → `wait_status "$Q3" confirmed 10`; `seats "$N2"` → `0`
- quando:
  1. `gest orga E2E-PAINEL-02-0 "$N2"`; `snap "$N2" > "$TMPD/n2.snap"`;
     `fpost orga E2E-PAINEL-02-a E2E-PAINEL-02-0 "/organizador/eventos/$N2/editar" capacity=1`
  2. `fpost orga E2E-PAINEL-02-b E2E-PAINEL-02-0 "/organizador/eventos/$N2/editar" 'price=150,00' capacity=3`
  3. `marca`; `buy "$N2" p4@example.com 4000000000000001` (`Q4`); `wait_status "$Q4" confirmed 10`
  4. `gest orga E2E-PAINEL-02-d "$N2"`
- então:
  - passo 1: **rejeitado com mensagem** (`novas E2E-PAINEL-02-a E2E-PAINEL-02-0`; `volta E2E-PAINEL-02-a capacity 1`); `snap` igual a `n2.snap`
  - passo 2: **aceito**; `psql_q "select capacity, price_cents from events where id = '$N2'"` → `3|15000`;
    `item "$N2"` com `"priceCents":15000` e `"availableSeats":1`
  - passo 3: `202` e sem `ESTOUROU`
  - passo 4: `painel E2E-PAINEL-02-d` →
    `Confirmados=3|Pendentes=0|Check-ins=0|Vagas disponíveis=0|Receita=R$ 350,00|Estornados=0`
  - preço vigente em cada compra: `psql_q "select id||':'||price_cents from tickets where event_id = '$N2' and status = 'confirmed' order by created_at"`
    → `<Q1>:10000`, `<Q3>:10000`, `<Q4>:15000`
- evidência esperada: saídas em ordem (`buy`, `wait_status`, `.h`/`.html`/`.corpo`, `novas`, `item`, `painel`,
  consultas) em `E2E-PAINEL-02.txt`; por último `fim_item E2E-PAINEL-02` → `sem-limite E2E-PAINEL-02`
- regras: R03, R05, R12

#### `E2E-PAINEL-03` — painel do passo 15: rajada pela API em evento criado pela interface
- dado: sessão `orga`; `criar orga E2E-PAINEL-03-c "PN3 $S" "$D30" "Estádio $S" 5 '10,00'` → **aceito**;
  `salva E4 "$(evid "PN3 $S")"`; `gest orga E2E-PAINEL-03-g "$E4"`;
  `fpost orga E2E-PAINEL-03-p E2E-PAINEL-03-g "/organizador/eventos/$E4/publicar"` → **aceito**; comando do passo
  15 do enunciado gravado em arquivo, sem recuo, só com `--max-time 10` acrescentado ao `curl`:

```sh
cat > "$TMPD/burst-painel.sh" <<'EOF'
seq 30 | xargs -P 30 -I{} curl -s --max-time 10 -o /dev/null -w "%{http_code}\n" \
  -X POST "$API/api/partner/events/$E4/purchases" \
  -H "X-Api-Key: $KEY" -H "Content-Type: application/json" \
  -d '{"buyerEmail":"carga{}@example.com","cardNumber":"4000000000000001"}' | sort | uniq -c
EOF
```

- quando: `bg burstp sh "$TMPD/burst-painel.sh"`; `espera burstp 60`; `T_REF` = fim da rajada,
  `salva T_REF "$(sed -n 's/^exit=[0-9]* fim=\([0-9]*\).*/\1/p' "$EV/_burstp.txt")"`, e
  `espera_painel orga E2E-PAINEL-03-a "$E4" 'Confirmados=5|Pendentes=0|Check-ins=0|Vagas disponíveis=0|Receita=R$ 50,00|Estornados=0' 10`
- então:
  - `espera` → `exit=0` dentro de 60 s; `grep -v '^exit=' "$EV/_burstp.txt" | awk '{print $1, $2}'` → exatamente
    `5 202` e `25 409`
  - `espera_painel` → `painel ok`, sem `ESTOUROU` (até 10 s, consultando a cada 1 s)
  - `psql_q "select occupied, capacity from events where id = '$E4'"` → `5|5`
- evidência esperada: `_burstp.txt`, saída do `awk`, de `espera_painel` e da consulta; por último `fim_item E2E-PAINEL-03` → `sem-limite E2E-PAINEL-03`
- regras: R07, R12

#### `E2E-LOT-01` — lotação abaixo das vagas ocupadas por compras da API (pendentes contam) é rejeitada (CX-05)
- dado: sessão `orga`; `criar orga E2E-LOT-01-c "LOT1 $S" "$D30" "Auditório $S" 4 '30,00'` → **aceito**;
  `salva L1 "$(evid "LOT1 $S")"`; `gest orga E2E-LOT-01-g "$L1"`;
  `fpost orga E2E-LOT-01-p E2E-LOT-01-g "/organizador/eventos/$L1/publicar"` → **aceito**
- quando (uma chamada): `marca; salva T_L1 "$T_REF"`; `buy "$L1" l1a@example.com 4000000000000003`
  (`LA`), `buy … 4000000000000004` (`LB`), `buy … 4000000000000001` (`LC`); `wait_status "$LC" confirmed 10`;
  `seats "$L1"` → `1`; `gest orga E2E-LOT-01-0 "$L1"`; `snap "$L1" > "$TMPD/l1.snap"`; com `el` < 29:
  `fpost orga E2E-LOT-01-a E2E-LOT-01-0 "/organizador/eventos/$L1/editar" capacity=2`
- então:
  - `a` **rejeitado com mensagem** (`novas E2E-LOT-01-a E2E-LOT-01-0`; `volta E2E-LOT-01-a capacity 2`); `snap` igual a
    `l1.snap`; `seats "$L1"` → `1`; `el` impresso < 29 (`LA` e
    `LB` ainda pendentes: `tkt_status` → `pending` e `pending`)
  - até as ocupadas é aceito: `fpost orga E2E-LOT-01-b E2E-LOT-01-0 "/organizador/eventos/$L1/editar" capacity=3`
    → **aceito**; `seats "$L1"` → `0`; `buy "$L1" l1x@example.com 4000000000000001` → `409 {"error":"sold_out"}`
  - `salva T_REF "$T_L1"`; `ate 45`: `tkt_status "$LA"` → `confirmed`, `tkt_status "$LB"` → `declined`; `seats "$L1"` → `1`;
    `gest orga E2E-LOT-01-d "$L1"`; `painel` →
    `Confirmados=2|Pendentes=0|Check-ins=0|Vagas disponíveis=1|Receita=R$ 60,00|Estornados=0`
  - de novo abaixo das ocupadas: `fpost orga E2E-LOT-01-e E2E-LOT-01-d "/organizador/eventos/$L1/editar" capacity=1`
    → **rejeitado com mensagem** (`novas E2E-LOT-01-e E2E-LOT-01-d`; `volta E2E-LOT-01-e capacity 1`);
    `psql_q "select capacity, occupied from events where id = '$L1'"` → `3|2`
- evidência esperada: saídas em ordem com os `el`, `.h`/`.html`/`.corpo`, `seats`, `painel` e consultas; por último `fim_item E2E-LOT-01` → `sem-limite E2E-LOT-01`
- regras: R03, R05, R12

#### `E2E-LOT-02` — redução de lotação simultânea a compras nunca deixa ocupadas acima da lotação (prova de invariante)
- escopo: prova só o invariante na borda (ocupadas nunca acima da lotação, resultado sempre coerente com a
  resposta da edição). Qual das duas combinações sai depende da corrida, e qualquer uma aprova; o aceite de
  aumento e de redução até as ocupadas é comprovado por `UI-EDIT-03` e `E2E-LOT-01`, e a corrida controlada pelo
  gate de concorrência (`GATE-F04-01`, `capacity-edit.test.ts`)
- dado: sessão `orga`; três eventos novos de A, um por rodada `r` = 1, 2, 3:
  `salva LR<r> "$(fx_event --organizer org.a@catraca.test --capacity 5 --price-cents 1000 --status published --name "LOT2-<r> $S")"`;
  script da rajada gravado em arquivo, sem recuo:

```sh
cat > "$TMPD/lot2.sh" <<'EOF'
seq 10 | xargs -P 10 -I{} curl -s --max-time 10 -o /dev/null -w "%{http_code}\n" \
  -X POST "$API/api/partner/events/$EVL/purchases" \
  -H "X-Api-Key: $KEY" -H "Content-Type: application/json" \
  -d '{"buyerEmail":"lot{}@example.com","cardNumber":"4000000000000001"}' | sort | uniq -c
EOF
```

- quando: para cada rodada `r`, numa chamada: `gest orga E2E-LOT-02-g<r> "$LR<r>"`; então, sem pausa,
  `export EVL="$LR<r>"; bg lot2r<r> sh "$TMPD/lot2.sh"` e imediatamente
  `fpost orga E2E-LOT-02-e<r> E2E-LOT-02-g<r> "/organizador/eventos/$LR<r>/editar" capacity=3`; depois
  `espera lot2r<r> 60`
- então, para cada rodada:
  - `espera` → `exit=0` dentro de 60 s; `N202` = número na linha `202` de
    `grep -v '^exit=' "$EV/_lot2r<r>.txt" | awk '{print $1, $2}'` (0 se não houver), e a soma das contagens = `10`
  - `psql_q "select capacity||'|'||occupied from events where id = '$LR<r>'"` é exatamente `3|3` (edição aceita:
    `st E2E-LOT-02-e<r>` é `2xx`/`3xx` e `N202` = `3`) ou `5|5` (edição rejeitada: status `4xx`/`200` e `N202` = `5`);
    qualquer outra combinação reprova
  - nunca acima da lotação:
    `psql_q "select count(*) from events where id in ('$LR1','$LR2','$LR3') and occupied > capacity"` → `0`
- evidência esperada: `_lot2r1.txt` a `_lot2r3.txt`, status e `.corpo` das edições, consultas, e qual dos dois
  resultados saiu em cada rodada; por último `fim_item E2E-LOT-02` → `sem-limite E2E-LOT-02`
- regras: R03, R07

#### `E2E-CANC-01` — cancelar pela página aberta antes das compras: estorno, cancelamento, 45 s, painel (CX-06; passos 12–14)
- dado: sessão `orga`; `criar orga E2E-CANC-01-c "E3 $S" "$D30" "Teatro E3 $S" 5 '50,00'` → **aceito**;
  `salva E3 "$(evid "E3 $S")"`; `gest orga E2E-CANC-01-g "$E3"`;
  `fpost orga E2E-CANC-01-p E2E-CANC-01-g "/organizador/eventos/$E3/publicar"` → **aceito**;
  página de gestão aberta **antes das compras**: `gest orga E2E-CANC-01-aberta "$E3"` → `200`, com ação
  `…/$E3/cancelar` ≥ 1
- quando (uma chamada):
  1. `salva T_T5 "$(date +%s)"`; `buy "$E3" t5@example.com 4000000000000003` → `202` (`T5`);
     `buy "$E3" t6@example.com 4000000000000001` → `202` (`T6`)
  2. `salva T_REF "$T_T5"`; `wait_status "$T6" confirmed 20` → sem `ESTOUROU`; `el` impresso < 25 (se ≥ 25, a execução é
     inválida: refazer o item com nomes novos, sem contar como falha)
  3. `salva T_CANC "$(date +%s)"`; `fpost orga E2E-CANC-01-x E2E-CANC-01-aberta "/organizador/eventos/$E3/cancelar"`
     (o formulário da página aberta no `dado`)
- então:
  - passo 3: **aceito**
  - em até 10 s, consultando a cada 1 s (`salva T_REF "$T_CANC"`): `wait_status "$T6" refunded 10` e
    `wait_status "$T5" cancelled 10` → nenhum `ESTOUROU`
  - `seats "$E3"` → `ausente`; `buy "$E3" t7@example.com 4000000000000001` → `404 {"error":"event_not_available"}`
  - `psql_q "select status, occupied from events where id = '$E3'"` → `cancelled|0`
  - não permite editar: `gest orga E2E-CANC-01-d "$E3"` → `200`; ações `…/$E3/editar` e `…/$E3/publicar` → `0`;
    `tem E2E-CANC-01-d "$(attr name capacity)"` → `0`; `painel E2E-CANC-01-d` →
    `Confirmados=0|Pendentes=0|Check-ins=0|Vagas disponíveis=0|Receita=R$ 0,00|Estornados=1`
  - nem por POST direto: `snap "$E3" > "$TMPD/e3.snap"`;
    `editar orga E2E-CANC-01-e "$E3" "E3 volta $S" "$D30" "Teatro E3 $S" 10 '50,00'` e
    `req orga E2E-CANC-01-r -X POST "$WEB/organizador/eventos/$E3/publicar"` → **sem efeito**
  - `salva T_REF "$T_T5"`; `ate 45`: `tkt_status "$T5"` → `cancelled`; `tkt_status "$T6"` → `refunded`;
    `psql_q "select applied from gateway_requests where ticket_id = '$T5'"` → `f`; `gest orga E2E-CANC-01-f "$E3"`;
    `painel E2E-CANC-01-f` → `Confirmados=0|Pendentes=0|Check-ins=0|Vagas disponíveis=0|Receita=R$ 0,00|Estornados=1`;
    `seats "$E3"` → `ausente`
- evidência esperada: saídas em ordem (com `t=` e `el`), `.h`/`.html`/`.corpo` da página aberta e do cancelamento,
  `painel`, `cmp` e consultas em `E2E-CANC-01.txt` (screenshot opcional da página depois do cancelamento); por último `fim_item E2E-CANC-01` → `sem-limite E2E-CANC-01`
- regras: R11, R12
