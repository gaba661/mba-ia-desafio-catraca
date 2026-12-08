# Contrato: F05 Vitrine e Meus ingressos

> Não se edita depois de avaliado. Mudou o comportamento prometido: nova versão do contrato e nova avaliação.

## Pré-requisitos
- **Sessão de shell (cada chamada de Bash começa em shell novo):** no início da avaliação, `W=$(mktemp -d)`
  (fora do repositório) e um arquivo `"$W/env.sh"` com `export W="$W" RAIZ=<raiz do repositório> EV=<pasta de
  evidências> TMPD="$W"`. **Todo item e toda chamada começam com** `. <caminho literal>/env.sh && cd "$RAIZ"`.
  Todo valor descoberto durante a avaliação (`WEB`, `API`, `PROJECT`, `KEY`, `S`, ids, códigos, e-mails, `T_*`, `T0_*`)
  vai para o `env.sh` com `salva NOME valor` ou `salvaid NOME valor` (ids e códigos); nunca fica só numa variável do
  shell. Exceção: variáveis usadas e descartadas dentro de uma mesma chamada.
- **Sufixo único** (para não depender do estado do banco): `echo "export S=$(date +%s)" >> "$W/env.sh"` uma vez,
  no início. Todo nome, local de evento e e-mail de conta criado por este contrato contém `$S`; toda consulta ao banco
  filtra pelos ids, códigos ou e-mails criados no próprio item.
- **Funções de apoio** (POSIX `sh`; valem em bash e zsh, Linux e macOS). Acrescentar ao `env.sh` uma vez,
  literalmente; os dois blocos começam na coluna 0 (o `EOF` final não pode ter recuo). As funções vêm do contrato da
  F04 (mesmos nomes e comportamento), com `salva` mais estrita, `salvaid` e as funções da vitrine no fim:

```sh
cat >> "$W/env.sh" <<'EOF'
# _arvore <pid>: o pid e todos os descendentes, um por linha (pgrep -P recursivo; Linux e macOS). Só lista; quem mata é lim, de uma vez.
_arvore() { echo "$1"; for _ac in $(pgrep -P "$1" 2>/dev/null); do _arvore "$_ac"; done; }
# lim <s> <comando…>: limite real de tempo; depois de <s> s mata o comando e toda a árvore de processos dele (npm → node,
# docker compose exec …), retorno ≠ 0, e anota em $EV/_limites.txt.
lim() { _ls=$1; shift; "$@" & _lp=$!; ( sleep "$_ls"; if kill -0 "$_lp" 2>/dev/null; then echo "LIMITE ${_ls}s: $*" >> "$EV/_limites.txt"; kill $(_arvore "$_lp") 2>/dev/null; fi ) </dev/null >/dev/null 2>&1 & _lw=$!; wait "$_lp"; _lr=$?; kill "$_lw" 2>/dev/null; return $_lr; }
# salva <NOME> <valor>: exporta e grava no env.sh; recusa (retorno 1, "VALOR INVÁLIDO") valor vazio, com quebra de linha, com aspas
# simples ou igual a um marcador de falha das funções (ausente…, AUSENTE…, AMBIGUO…, SEM-…, FIXTURE-FALHOU, EVENTO-AUSENTE).
salva() { _sv=$2; case "$_sv" in ''|ausente*|AUSENTE*|AMBIGUO*|SEM-*|FIXTURE-FALHOU*|EVENTO-AUSENTE*|*\'*) echo "VALOR INVÁLIDO para $1: '$_sv'"; return 1;; esac; if [ "$(printf '%s' "$_sv" | wc -l)" -gt 0 ]; then echo "VALOR INVÁLIDO para $1 (várias linhas)"; return 1; fi; eval "export $1=\$_sv"; printf "export %s='%s'\n" "$1" "$_sv" >> "$W/env.sh"; }
# salvaid <NOME> <valor>: como salva, mas só aceita um id (evt_/tkt_/usr_ + 12 de [a-z2-7]) ou um código de ingresso (8 de [A-HJKMNP-Z2-9]).
salvaid() { if printf '%s\n' "$2" | grep -Eq '^((evt|tkt|usr)_[a-z2-7]{12}|[A-HJKMNP-Z2-9]{8})$'; then salva "$1" "$2"; else echo "ID INVÁLIDO para $1: '$2'"; return 1; fi; }
# marca: T_REF = agora, gravado no env.sh (usar imediatamente antes da ação de referência).
marca() { salva T_REF "$(date +%s)"; }
psql_q() { lim 30 docker compose -p "$PROJECT" exec -T -e PGOPTIONS='-c statement_timeout=30000' db psql -U catraca -d catraca -tA -c "$1"; }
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
# el: segundos desde T_REF; T_REF vazio ou não numérico → "T_REF INVÁLIDO" e retorno 1 (ate, wait_status e espera_painel param junto).
el() { case "$T_REF" in ''|*[!0-9]*) echo "T_REF INVÁLIDO: '$T_REF'" >&2; return 1;; esac; echo $(( $(date +%s) - T_REF )); }
ate() { el >/dev/null || return 1; while [ "$(el)" -lt "$1" ]; do sleep 1; done; }
wait_status() { el >/dev/null || return 1; while :; do _ws=$(tkt_status "$1"); _we=$(el); if [ "$_ws" = "$2" ]; then echo "$1 status=$_ws t=${_we}s"; return 0; fi; if [ "$_we" -ge "$3" ]; then echo "$1 status=$_ws t=${_we}s ESTOUROU"; return 1; fi; sleep 1; done; }
# entrar <persona> <email> <senha>: login com jar novo; imprime o status (aceito = 3xx).
entrar() { rm -f "$TMPD/$1.jar"; req "$1" "_entrar-$1" --data-urlencode "email=$2" --data-urlencode "password=$3" "$WEB/entrar"; }
# dia <n> [HH:MM]: data local de São Paulo (UTC-3) daqui a <n> dias (n pode ser negativo) → "AAAA-MM-DDTHH:MM" (padrão 21:00).
dia() { node -e 'const d=new Date(Date.now()-3*36e5+Number(process.argv[1])*864e5);console.log(d.toISOString().slice(0,10)+"T"+process.argv[2])' -- "$1" "${2:-21:00}"; }
# criar <persona> <base> <nome> <startsAt> <local> <lotação> <preço> [args extras do curl…]: POST de criação; imprime o status.
criar() { _c1=$1; _c2=$2; _c3=$3; _c4=$4; _c5=$5; _c6=$6; _c7=$7; shift 7; req "$_c1" "$_c2" --data-urlencode "name=$_c3" --data-urlencode "startsAt=$_c4" --data-urlencode "venue=$_c5" --data-urlencode "capacity=$_c6" --data-urlencode "price=$_c7" "$@" "$WEB/organizador/eventos/novo"; }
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
# mesma <base1> <id1> <base2> <id2>: mesmo status e mesmo corpo, depois de apagar o id pedido de cada corpo.
mesma() { _m1=$(st "$1"); _m2=$(st "$3"); sed "s/$2//g" "$EV/$1.html" > "$TMPD/m1.html"; sed "s/$4//g" "$EV/$3.html" > "$TMPD/m2.html"; if [ -n "$_m1" ] && [ "$_m1" = "$_m2" ] && cmp -s "$TMPD/m1.html" "$TMPD/m2.html"; then echo "iguais status=$_m1"; else echo "DIFERENTES status=$_m1/$_m2"; fi; }
# semdados <base> <texto…>: quantas linhas do corpo contêm cada texto literal (esperado 0 para todos).
semdados() { _sb=$1; shift; for _st in "$@"; do printf '%s => %s\n' "$_st" "$(grep -F -c -- "$_st" "$EV/$_sb.html")"; done; }
# ---- funções da F05 ----
ms() { node -e 'console.log(Date.now())'; }
# pagina <persona> <base> <evento>: GET /eventos/<evento> com o jar da persona (visitante: vreq <base> "$WEB/eventos/<evento>").
pagina() { req "$1" "$2" "$WEB/eventos/$3"; }
# comprar <persona> <base> <evento> <cartão>: POST direto de compra na vitrine (campo cardNumber); imprime o status; duração em ms em
# $EV/<base>.ms; grava T_RESP (instante logo depois da resposta) no env.sh.
comprar() { _k0=$(ms); req "$1" "$2" --data-urlencode "cardNumber=$4" "$WEB/eventos/$3/comprar"; _kr=$?; echo $(( $(ms) - _k0 )) > "$EV/$2.ms"; salva T_RESP "$(date +%s)" >/dev/null; return $_kr; }
# fcomprar <persona> <base> <base-da-página> <evento> [campo=valor…]: envia o formulário de compra da página salva, como o navegador
# (fpost com action /eventos/<evento>/comprar; "SEM-FORM" e retorno 3 se a página não tem esse formulário); duração em ms em $EV/<base>.ms;
# grava T_RESP (instante logo depois da resposta) no env.sh.
fcomprar() { _f1=$1; _f2=$2; _f3=$3; _f4=$4; shift 4; rm -f "$EV/$_f2.h" "$EV/$_f2.html" "$EV/$_f2.ms"; _k0=$(ms); fpost "$_f1" "$_f2" "$_f3" "/eventos/$_f4/comprar" "$@"; _kr=$?; echo $(( $(ms) - _k0 )) > "$EV/$_f2.ms"; salva T_RESP "$(date +%s)" >/dev/null; return $_kr; }
# cadastrar <persona> <nome> <email> <senha>: cadastro pela interface (POST /cadastro) com jar novo; imprime o status (aceito = 3xx, já logado: AC-F02-01).
cadastrar() { rm -f "$TMPD/$1.jar"; req "$1" "_cad-$1" --data-urlencode "name=$2" --data-urlencode "email=$3" --data-urlencode "password=$4" "$WEB/cadastro"; }
# tc <evento>: "ingressos|ocupadas" do evento (ingressos de todos os canais e status); evento inexistente → "EVENTO-AUSENTE".
tc() { _tc=$(psql_q "select (select count(*) from tickets where event_id = '$1')||'|'||occupied from events where id = '$1'"); printf '%s\n' "${_tc:-EVENTO-AUSENTE}"; }
# tweb <evento> <email>: ingressos da conta <email> no evento, um por linha "id|código|status|price_cents|channel", por created_at, id.
tweb() { psql_q "select t.id||'|'||t.code||'|'||t.status||'|'||t.price_cents||'|'||t.channel from tickets t join users u on u.id = t.user_id where t.event_id = '$1' and u.email = '$2' order by t.created_at, t.id"; }
# ult <evento> <email> <n>: campo <n> (1 id, 2 código, 3 status, 4 preço, 5 canal) do último ingresso de tweb (vazio se não há).
ult() { tweb "$1" "$2" | tail -n 1 | cut -d'|' -f"$3"; }
# tcampos <ticketId>: "ticketId=…|code=…|eventId=…|status=…|checkedIn=…", cada campo lido com jget de GET /api/partner/tickets/<id>.
tcampos() { tkt "$1" > "$TMPD/tc.json"; _to=""; for _tk in ticketId code eventId status checkedIn; do _to="$_to${_to:+|}$_tk=$(jget "$_tk" < "$TMPD/tc.json" 2>/dev/null)"; done; printf '%s\n' "$_to"; }
# sqlin: linhas da entrada padrão como lista SQL ('A','B'); sem linhas → ('').
sqlin() { awk -v q="'" 'BEGIN{printf "("} NF{printf "%s%s%s%s", (n++ ? "," : ""), q, $0, q} END{if (!n) printf "%s%s", q, q; print ")"}'; }
# Leitura tolerante do HTML (texto visível, entidades decodificadas, espaço não separável = espaço) por $W/f5.js:
# texto <base>: texto visível inteiro. trecho <base> <evento>: o card do evento na vitrine (do link href=".../eventos/<evento>" até o link
# de outro evento ou </main>), ou "AUSENTE". linha <base> <texto>: o <tr> (senão <li>, senão <article>) que contém <texto>, ou
# "AUSENTE"/"AMBIGUO(n)". rotulo <base> <código>: o único rótulo do brief (pendente, confirmado, recusado, cancelado, estornado) na linha
# do código, comparado exatamente (aceita "Status: " antes), ou "AUSENTE", "AMBIGUO(n)", "SEM-ROTULO", "VARIOS(…)".
# codigos <base>: códigos de ingresso (8 caracteres do alfabeto da arquitetura) no texto visível, um por linha, sem repetição.
f5() { node "$W/f5.js" "$1" "$EV/$2.html" "$3"; }
texto() { f5 texto "$1"; }
trecho() { f5 trecho "$1" "$2"; }
linha() { f5 linha "$1" "$2"; }
rotulo() { f5 rotulo "$1" "$2"; }
codigos() { f5 codigos "$1"; }
# casa <base> <evento> <regex ERE>: 1 se o card do evento na vitrine casa com a regex, 0 se não (card ausente também dá 0).
casa() { trecho "$1" "$2" | grep -Ec -- "$3"; }
# rdata <AAAA-MM-DDTHH:MM> → regex da data exibida "dd/MM/aaaa HH:mm" (aceita "," ou "às" antes da hora).
rdata() { node -e 'const [d,t]=process.argv[1].split("T");const [y,m,dd]=d.split("-");console.log(dd+"/"+m+"/"+y+",? (às )?"+t)' -- "$1"; }
# rpreco <reais, ex. 123,45> → regex do preço "R$ 123,45" (com ou sem espaço depois de R$).
rpreco() { printf 'R\\$ ?%s([^0-9]|$)\n' "$1"; }
# rvagas <n> → regex das vagas: "Vagas disponíveis: n", "Vagas disponíveis n", "Vagas: n" ou "n vagas (disponíveis)".
rvagas() { printf '(Vagas( disponíveis)?:? ?%s|(^| )%s vagas?( disponíve(l|is))?)([^0-9]|$)\n' "$1" "$1"; }
# espera_rotulo <persona> <base> <código> <rótulo> <limite>: GET /meus-ingressos a cada 1 s até o rótulo do código ser <rótulo> ou passar
# <limite> s de T_REF; imprime "<código> rótulo=… t=…s" (com " ESTOUROU" e retorno 1 se passou).
espera_rotulo() { el >/dev/null || return 1; [ -n "$3" ] || { echo "CÓDIGO VAZIO"; return 1; }; while :; do req "$1" "$2" "$WEB/meus-ingressos" >/dev/null; _rv=$(rotulo "$2" "$3"); _re=$(el); if [ "$_rv" = "$4" ]; then echo "$3 rótulo=$_rv t=${_re}s"; return 0; fi; if [ "$_re" -ge "$5" ]; then echo "$3 rótulo=$_rv t=${_re}s ESTOUROU"; return 1; fi; sleep 1; done; }
# ini_item <ID>: começo de item; apaga a anotação de limite que tenha sobrado de uma execução anterior.
ini_item() { rm -f "$EV/_limites.txt"; echo "início $1"; }
# fim_item <ID>: "sem-limite" se nenhum lim estourou; senão "LIMITE-ESTOUROU" (o item reprova) e o arquivo vira $EV/_limites-<ID>.txt.
fim_item() { if [ -e "$EV/_limites.txt" ]; then mv "$EV/_limites.txt" "$EV/_limites-$1.txt"; echo "LIMITE-ESTOUROU $1"; return 1; fi; echo "sem-limite $1"; }
EOF
```

```sh
cat > "$W/f5.js" <<'EOF'
// f5.js <cmd> <arquivo.html> [arg]: leitura tolerante do HTML da vitrine e de Meus ingressos (texto visível, sem tags).
const fs=require("fs");
const [cmd,file,arg=""]=process.argv.slice(2);
const h=fs.readFileSync(file,"utf8");
const dec=s=>s.replace(/&nbsp;/gi," ").replace(/&#x([0-9a-f]+);/gi,(_,x)=>String.fromCodePoint(parseInt(x,16))).replace(/&#(\d+);/g,(_,d)=>String.fromCodePoint(+d)).replace(/&quot;/g,'"').replace(/&apos;/g,"'").replace(/&lt;/g,"<").replace(/&gt;/g,">").replace(/&amp;/g,"&").replace(/ /g," ");
const toks=s=>s.replace(/<(script|style)\b[\s\S]*?<\/\1>/gi," ").split(/<[^>]*>/).map(x=>dec(x).replace(/\s+/g," ").trim()).filter(Boolean);
const LABELS=["pendente","confirmado","recusado","cancelado","estornado"];
const bloco=n=>{for(const tag of ["tr","li","article"]){const re=new RegExp("<"+tag+"\\b[^>]*>([\\s\\S]*?)</"+tag+">","gi");const f=[];for(const m of h.matchAll(re)){const t=toks(m[1]);if(t.some(x=>x.includes(n)))f.push(t)}if(f.length)return f}return []};
const um=f=>f.length===1?null:(f.length?"AMBIGUO("+f.length+")":"AUSENTE");
if(cmd==="texto"){console.log(toks(h).join(" "))}
else if(cmd==="trecho"){
  const re=/href\s*=\s*["']?(?:https?:\/\/[^\/"'\s>]*)?\/eventos\/([^"'\s>?#\/]+)/gi;let st=-1,en=-1;
  for(const m of h.matchAll(re)){if(st<0){if(m[1]===arg)st=m.index}else if(m[1]!==arg){en=m.index;break}}
  if(st<0){console.log("AUSENTE")}else{if(en<0){const e=h.indexOf("</main>",st);en=e<0?h.length:e}
  const seg=h.slice(st,en);console.log(toks(seg.slice(seg.indexOf(">")+1).replace(/<[^>]*$/,"")).join(" "))}}
else if(cmd==="linha"){const f=bloco(arg);console.log(um(f)??f[0].join(" "))}
else if(cmd==="rotulo"){const f=bloco(arg);const e=um(f);if(e){console.log(e)}else{const s=[...new Set(f[0].map(x=>x.replace(/^status:?\s*/i,"")).filter(x=>LABELS.includes(x)))];console.log(s.length===1?s[0]:(s.length?"VARIOS("+s.join(",")+")":"SEM-ROTULO"))}}
else if(cmd==="codigos"){const s=new Set();for(const t of toks(h))for(const m of t.matchAll(/(?<![A-Za-z0-9])[A-HJKMNP-Z2-9]{8}(?![A-Za-z0-9])/g))s.add(m[0]);console.log([...s].sort().join("\n"))}
else{console.log("COMANDO-DESCONHECIDO");process.exit(2)}
EOF
```

- **Datas:** uma vez, no início: `salva D30 "$(dia 30)"` e `salva D35 "$(dia 35)"` (formato `AAAA-MM-DDTHH:MM`,
  horário de São Paulo; o fixture recebe `--starts-at "$D30:00-03:00"`).
- **Ids e códigos:** todo id de evento ou de ingresso e todo código citado entre parênteses (`B1`, `TB1`, `CB1`…) é
  gravado com `salvaid` logo depois de obtido. `salva`/`salvaid` que imprime `VALOR INVÁLIDO` ou `ID INVÁLIDO`
  reprova o item (nenhuma conferência roda com id vazio ou com marcador de falha).
- **Personas e sessões:** `orga` (Organizador A) e `par` (Participante da seed), com as credenciais do README (seção
  Credenciais): uma vez, depois do `up`, `entrar orga org.a@catraca.test organizador-a-123` e
  `entrar par participante@catraca.test participante-123` → cada um `3xx`. Os itens reusam esses jars (sessão de 7
  dias). Contas novas (`p5`, `pa`, `pb`) são criadas pela interface com `cadastrar`, com e-mail contendo `$S`. O
  visitante usa sempre `vreq` ou `rm -f "$TMPD/vis.jar"` antes de usar a persona `vis` (jar novo, nunca faz login).
- **Superfície da F05** (ver `spec.md`, seção 5): `GET /` (vitrine), `GET /eventos/<id>` (página do evento),
  `POST /eventos/<id>/comprar` com o campo `cardNumber` (formulário `action="/eventos/<id>/comprar"`),
  `GET /meus-ingressos`. Na vitrine, o card de cada evento começa pelo link do nome (`href="/eventos/<id>"`) e
  traz depois data, local, preço, vagas e, sem vaga, `Ingressos esgotados` (`spec.md`, seção 3, "Marcação do card");
  `trecho` recorta o card por esse link. Formatos exibidos (`docs/arquitetura.md` 4.4 e 4.11): data `dd/MM/aaaa HH:mm`,
  preço `R$ 123,45`; as regex (`rdata`, `rpreco`, `rvagas`) toleram variações de pontuação e de rótulo. Em "Meus
  ingressos", uma linha (`<tr>`, `<li>` ou `<article>`) por ingresso. Da F04, para os cenários cruzados: `criar`, `gest`, `fpost` em
  `/organizador/eventos/<id>/publicar`, `…/editar`, `…/cancelar` e o `painel`.
- **Critérios comuns** (valem para todos os itens):
  - **compra aceita** (vitrine): status `3xx` e `locpath <base>` = `/meus-ingressos` (AC-F05-03; o código exato do
    `3xx` não é avaliado); `cat "$EV/<base>.ms"` < `2000` (respondida sem esperar o gateway, cuja resposta mais rápida
    leva 2 s: R06); o item confere o ingresso criado no banco (`tweb`/`ult`).
  - **compra rejeitada com mensagem** (cartão inválido): status `200` ou `4xx`, **exceto** `401`, `403` e `404` (nunca
    `3xx` nem `5xx`); `novas <resposta> <página limpa do evento>` imprime pelo menos uma linha; `tc <evento>` igual ao
    esperado no item (nenhum ingresso criado, nenhuma vaga ocupada). O texto da mensagem não é avaliado (o PRD não fixa).
  - **esgotado** (tentativa sem vaga na vitrine): status `200` ou `4xx`, **exceto** `401`, `403` e `404` (nunca `3xx`
    nem `5xx`); `has <resposta> 'Ingressos esgotados'` ≥ 1; `tc <evento>` igual ao esperado no item.
  - **compra barrada** (organizador; evento rascunho ou cancelado): status qualquer, exceto `5xx`, e não `3xx` com
    `locpath` = `/meus-ingressos`; `tc <evento>` igual ao esperado no item (nenhum ingresso).
  - **não disponível** (página de evento rascunho ou cancelado): `mesma <resposta> <id> <resposta para evt_aaaaaaaaaaaa> evt_aaaaaaaaaaaa`
    (a mesma requisição, pela mesma persona, com um id que não existe) → `iguais status=4xx`; `semdados <resposta>`
    com o nome e o local do evento → todos `0`; `tem <resposta> "$(attr name cardNumber)"` → `0`.
  - **formulário de compra presente**: `tem <base> "$(attr action /eventos/<id>/comprar)"` ≥ 1 e
    `tem <base> "$(attr name cardNumber)"` ≥ 1. **ausente**: os dois `tem` → `0`.
  - **guard de visitante**: status `3xx` e `locpath <base>` = `/entrar` (AC-F02-06, AC-F05-02).
  - **aceito** (ações do organizador da F04: criar, publicar, editar, cancelar): status `2xx` ou `3xx`; o efeito
    descrito no item aparece no banco; se `3xx`, `seguir` leva a uma página `200`.
  - **início e fim de item:** todo item começa com `ini_item <ID>` (apaga `$EV/_limites.txt` que tenha sobrado) e
    termina com `fim_item <ID>` → `sem-limite <ID>`; `LIMITE-ESTOUROU` reprova o item (algum `lim` matou um comando
    dele).
  - **execução inválida** (só onde o item diz): a resposta da compra levou menos de 2000 ms (`.ms`) e mesmo assim o
    `el` impresso logo depois é ≥ 2 (a máquina demorou entre os comandos, não o produto). Refaz-se o item uma única vez,
    com evento novo e, se houver, conta nova (outro sufixo, ex.: `"$S-r"`); a segunda execução vale. Resposta da compra
    com 2000 ms ou mais é `REPROVADO` (não esperou o gateway: R06), nunca "inválida".
- **Serviços:** Docker com Compose v2; `bg up npm run up` na raiz e `espera up 600` (repetir, cada vez numa chamada
  nova, enquanto retornar 2). Das linhas impressas: `grep -E '^(WEB|API|PROJECT|KEY)=' "$EV/_up.txt" | sed 's/^/export /' >> "$W/env.sh"`.
  Nunca supor porta; `$WEB` e `$API` são o mesmo endereço.
- **Estado:** contas e chave da seed; eventos criados pelo próprio item pelo fixture da F01
  (`fx_event --organizer <email> …`) ou pela interface do organizador (`criar`, `fpost`), nunca reaproveitados de outro
  item. Cartões do brief: `4000000000000001` (aprovado, 2–5 s), `4000000000000002` (recusado, 2–5 s),
  `4000000000000003` (aprovado, 30–40 s), `4000000000000004` (recusado, 30–40 s), `4000000000009999` (outro final:
  recusado, 2–5 s).
- **Configuração:** atrasos padrão do gateway (sem `GATEWAY_DELAY_SCALE` no ambiente do produto).
- **Limites de tempo:** todo comando tem limite real; passou = `REPROVADO`. `curl` sempre com `--max-time 10`
  (dentro das funções e dos scripts); `psql_q` e `fx_event` 30 s (`lim`); `npm run up` 600 s na primeira subida e
  `npm run gates` 900 s, sempre por `bg` + `espera`. Cada chamada de `espera` dura no máximo ~90 s e devolve
  `ainda rodando` (retorno 2) para ser chamada de novo. `lim` mata a árvore inteira do comando (ex.: `npm` → `node`;
  `docker compose -p "$PROJECT" exec`), não só o processo direto; `psql_q` usa o `PROJECT` impresso por `npm run up`.
  Esperas de produto: `marca` (grava `T_REF` no `env.sh`) **imediatamente antes** da ação de referência (compra pela
  API ou POST do organizador), consultas a cada 1 s (`espera_rotulo`, `wait_status`, `espera_painel`); limites contados
  de `T_REF`. **Compra na vitrine:** `comprar`/`fcomprar` gravam `T_RESP` logo depois da resposta; os limites de
  "confirmado/recusado em até 5 s" contam de `T_RESP` (`salva T_REF "$T_RESP"` antes de `espera_rotulo`), porque o
  brief dá ao gateway até 5 s a partir da compra e a compra só existe quando a resposta chega (o `date +%s` trunca o
  segundo, o que dá até 1 s de folga contra o produto, nunca a favor). O `marca` antes da compra serve só para o `el`
  da checagem de `pendente`. Um item longo pode ser dividido em várias chamadas nos pontos marcados
  (os instantes de referência ficam no `env.sh`); nenhuma chamada passa de ~100 s.
- **Ordem sugerida:** `UI-VIT-01`, `UI-VIT-02`, `UI-BUY-00` a `UI-BUY-03`, `UI-ESG-01` a `UI-ESG-03`, `UI-MEUS-01`,
  `E2E-MEUS-01`, `E2E-ESTOQUE-01`, `E2E-VIT-01` e, por último e sozinho, `GATE-F05-01`. Um item por vez (nenhum item
  roda em paralelo com outro).
- **Ferramentas:** `curl`, `awk`, `grep`, `sed` (sem `-i`), `cmp`, `sort`, `uniq`, `seq`, `xargs`, `cut`, `tr`,
  Node ≥ 22. `playwright-cli` opcional para screenshot da vitrine e de Meus ingressos (evidência adicional; o veredito
  vem do status, do HTML, da API e do banco).

## Gates
- `npm run gates` — código 0, com a contagem de testes de cada suíte na saída e as suítes da F05 nomeadas (ver
  `GATE-F05-01`).

#### `GATE-F05-01` — gates verdes com as suítes da F05 (marcação da vitrine, vitrine e compra, Meus ingressos, rajada na vitrine)
- dado: `git diff --quiet HEAD -- src tests && echo sem-alteracoes` → `sem-alteracoes` e
  `git status --porcelain -- src tests` → vazio (nada modificado nem fora do git em `src/` e `tests/`); nenhum outro
  item com limite de tempo em execução
- quando: `bg gates npm run gates` e `espera gates 900` (repetir, cada vez numa chamada nova, enquanto retornar 2)
- então:
  - `exit=0` e `dur` ≤ 900 s; a saída contém `<== gate unit: ok`, `<== gate integration: ok`,
    `<== gate concurrency: ok`; `grep -E 'Tests .*failed' "$EV/_gates.txt"` → nada
  - as quatro suítes da F05, com os nomes de arquivo fixados no `plan.md` e na `spec.md` (seção 7), cada uma com
    N ≥ 1 testes (linha do vitest `|projeto| <arquivo> (N tests)`):
    - `grep -E '\|unit\| tests/unit/storefront-html\.test\.ts \([1-9][0-9]* tests?\)' "$EV/_gates.txt"` → ao menos 1 linha
    - `grep -E '\|integration\| tests/integration/storefront\.test\.ts \([1-9][0-9]* tests?\)' "$EV/_gates.txt"` → ao menos 1 linha
    - `grep -E '\|integration\| tests/integration/my-tickets\.test\.ts \([1-9][0-9]* tests?\)' "$EV/_gates.txt"` → ao menos 1 linha
    - `grep -E '\|concurrency\| tests/concurrency/storefront-burst\.test\.ts \([1-9][0-9]* tests?\)' "$EV/_gates.txt"` → ao menos 1 linha
  - depois, `lim 30 docker ps -a --filter label=com.docker.compose.project=$PROJECT-gates -q` → vazio
- evidência esperada: `_gates.txt` e a saída dos `grep` e do `docker ps` em `GATE-F05-01.txt`; por último `fim_item GATE-F05-01` → `sem-limite GATE-F05-01`
- regras: R06, R07, R09

## Mapa de cobertura
| Critério (ID do PRD + texto) | Itens |
|---|---|
| AC-F05-01 A vitrine, sem login, lista só eventos publicados e não cancelados, com nome, data, local, preço e vagas (R02). | `UI-VIT-01`, `UI-VIT-02`, `E2E-VIT-01` |
| AC-F05-02 Visitante que tenta comprar é levado ao login; cartão fora de 16 dígitos é rejeitado sem criar ingresso. | `UI-BUY-00`, `UI-BUY-02` |
| AC-F05-03 Participante compra um ingresso; a compra nasce pendente e ele é levado a "Meus ingressos" sem esperar o gateway (R06). | `UI-BUY-01`, `UI-BUY-03`, `E2E-ESTOQUE-01` |
| AC-F05-04 Sem vaga, a vitrine exibe `Ingressos esgotados` no lugar da compra, e uma tentativa que perde a última vaga recebe a mesma mensagem (R07). | `UI-ESG-01`, `UI-ESG-02`, `UI-ESG-03`, `E2E-ESTOQUE-01` |
| AC-F05-05 "Meus ingressos" mostra evento, status (rótulo do brief) e código de cada ingresso do participante, e só os dele (R09). | `UI-MEUS-01`, `UI-BUY-01`, `UI-BUY-03`, `E2E-MEUS-01` |
| CX-07 Conta criada pela interface compra na vitrine e vê em "Meus ingressos" só os próprios ingressos (outro participante não vê os dela) (R09). | `E2E-MEUS-01`, `UI-BUY-01` |
| CX-08 Vitrine e API dividem a mesma lotação: com lotação 2, uma compra na vitrine e uma pela API esgotam o evento (vitrine `Ingressos esgotados`, API `409 sold_out`); recusa pelo gateway devolve a vaga à vitrine; o ingresso da vitrine fica `confirmado` em até 5 s e é consultável em `GET /api/partner/tickets/{id}` (R05, R06, R07, R08). | `E2E-ESTOQUE-01`, `UI-BUY-03` |
| CX-09 Rascunho do organizador fica fora da vitrine, publicado aparece e cancelado some; preço alterado pelo organizador aparece na vitrine e vale para a compra seguinte; compra feita na vitrine conta no painel e na Receita; ingresso de evento cancelado aparece como `estornado` em "Meus ingressos" (R02, R11, R12). | `E2E-VIT-01` |
| Provê (PRD, F05): vitrine, compra pela rota real sob concorrência e Meus ingressos cobertos pelas suítes automatizadas (R06, R07, R09) | `GATE-F05-01` |

Passos do Fluxo do avaliador exercitados aqui: 2 e 4 na vitrine (`E2E-VIT-01`), 5 (`UI-BUY-01`: cadastro pela
interface, compra com cartão final `0001`, `pendente` e `confirmado` em até 5 s recarregando), 7 na vitrine
(`E2E-ESTOQUE-01`: `Ingressos esgotados` para o participante com o evento lotado por vitrine + API, antes de 30 s) e
13 na vitrine (`E2E-VIT-01`: evento cancelado some da vitrine).

## UI
**Modo de verificação:** `curl` com cookie jar por persona (`req`, `vreq`, `pagina`, `comprar`, `fcomprar`,
`cadastrar`), conferindo status, `Location`, trechos do HTML (`has`, `tem`, `trecho`, `casa`, `linha`, `rotulo`,
`codigos`, `novas`, `semdados`), a API de parceiros (`seats`, `buy`, `tkt`) e o banco (`psql_q`, `tc`, `tweb`).

#### `UI-VIT-01` — vitrine sem login lista só publicados, com nome, data, local, preço e vagas
- dado:
  `salvaid VP "$(fx_event --organizer org.a@catraca.test --capacity 3 --price-cents 12345 --status published --name "VIT-P $S" --venue "Sala VP $S" --starts-at "$D30:00-03:00")"`;
  `salvaid VB "$(fx_event --organizer org.b@catraca.test --capacity 2 --price-cents 5000 --status published --name "VIT-B $S" --venue "Sala VB $S" --starts-at "$D35:00-03:00")"`;
  `salvaid VD "$(fx_event --organizer org.a@catraca.test --capacity 3 --price-cents 1000 --status draft --name "VIT-D $S" --venue "Sala VD $S")"`;
  `salvaid VC "$(fx_event --organizer org.a@catraca.test --capacity 3 --price-cents 1000 --status cancelled --name "VIT-C $S" --venue "Sala VC $S")"`
- quando: `vreq UI-VIT-01-v "$WEB/"`
- então:
  - `200`; `hdr UI-VIT-01-v Content-Type` começa com `text/html`; `hdr UI-VIT-01-v Cache-Control` contém `no-store`
  - card de `VP`: `trecho UI-VIT-01-v "$VP"` ≠ `AUSENTE`; `casa UI-VIT-01-v "$VP" "VIT-P $S"`,
    `casa … "$VP" "Sala VP $S"`, `casa … "$VP" "$(rdata "$D30")"`, `casa … "$VP" "$(rpreco 123,45)"` e
    `casa … "$VP" "$(rvagas 3)"` → `1` cada; `trecho UI-VIT-01-v "$VP" | grep -Fc -- 'Ingressos esgotados'` → `0`
  - card de `VB` (evento de outro organizador também está na vitrine): `casa` com `"VIT-B $S"`, `"Sala VB $S"`,
    `"$(rdata "$D35")"`, `"$(rpreco 50,00)"`, `"$(rvagas 2)"` → `1` cada
  - rascunho e cancelado fora: `semdados UI-VIT-01-v "VIT-D $S" "Sala VD $S" "$VD" "VIT-C $S" "Sala VC $S" "$VC"` →
    todos `0`
  - logado também vê a vitrine: `req par UI-VIT-01-p "$WEB/"` e `req orga UI-VIT-01-o "$WEB/"` → `200`;
    `casa <base> "$VP" "VIT-P $S"` → `1` e `semdados <base> "VIT-D $S" "VIT-C $S"` → `0` nas duas
  - página dinâmica: `buy "$VP" vit-$S@example.com 4000000000000001` → começa com `202`; `vreq UI-VIT-01-v2 "$WEB/"`;
    `casa UI-VIT-01-v2 "$VP" "$(rvagas 2)"` → `1`; `seats "$VP"` → `2`
- evidência esperada: `.h`/`.html` das requisições, saída de `trecho` dos dois cards, de `casa`, `semdados`, `buy` e
  `seats` em `UI-VIT-01.txt` (screenshot opcional); por último `fim_item UI-VIT-01` → `sem-limite UI-VIT-01`
- regras: R02, R05

#### `UI-VIT-02` — página do evento publicado com dados e formulário; rascunho, cancelado e inexistente não abrem
- dado:
  `salvaid PP "$(fx_event --organizer org.a@catraca.test --capacity 2 --price-cents 9990 --status published --name "PAG-P $S" --venue "Sala PP $S" --starts-at "$D30:00-03:00")"`;
  `salvaid PD "$(fx_event --organizer org.a@catraca.test --capacity 2 --price-cents 1000 --status draft --name "PAG-D $S" --venue "Sala PD $S")"`;
  `salvaid PC "$(fx_event --organizer org.a@catraca.test --capacity 2 --price-cents 1000 --status cancelled --name "PAG-C $S" --venue "Sala PC $S")"`
- quando: `vreq UI-VIT-02-v "$WEB/eventos/$PP"`
- então:
  - `200`; `Content-Type` começa com `text/html`; `Cache-Control` contém `no-store`
  - `has UI-VIT-02-v "PAG-P $S"` ≥ 1 e `has UI-VIT-02-v "Sala PP $S"` ≥ 1; `texto UI-VIT-02-v | grep -Ec -- "$(rdata "$D30")"`
    → `1`; `texto … | grep -Ec -- "$(rpreco 99,90)"` → `1`; `texto … | grep -Ec -- "$(rvagas 2)"` → `1`
  - **formulário de compra presente** (com `$PP`); `has UI-VIT-02-v 'Ingressos esgotados'` → `0`
  - logado: `pagina par UI-VIT-02-p "$PP"` → `200` e **formulário de compra presente**
  - `vreq UI-VIT-02-d "$WEB/eventos/$PD"`, `vreq UI-VIT-02-c "$WEB/eventos/$PC"`,
    `vreq UI-VIT-02-x "$WEB/eventos/evt_aaaaaaaaaaaa"`: `d` e `c` **não disponível**
    (`mesma UI-VIT-02-d "$PD" UI-VIT-02-x evt_aaaaaaaaaaaa` e `mesma UI-VIT-02-c "$PC" UI-VIT-02-x evt_aaaaaaaaaaaa`
    → `iguais status=4xx`; `semdados` com `"PAG-D $S" "Sala PD $S"` e `"PAG-C $S" "Sala PC $S"` → `0`)
  - o mesmo para o participante: `pagina par UI-VIT-02-pd "$PD"` e `pagina par UI-VIT-02-px evt_aaaaaaaaaaaa` →
    `mesma UI-VIT-02-pd "$PD" UI-VIT-02-px evt_aaaaaaaaaaaa` → `iguais status=4xx`
- evidência esperada: `.h`/`.html` das seis requisições, saída de `texto`, `tem`, `mesma`, `semdados` em
  `UI-VIT-02.txt`; por último `fim_item UI-VIT-02` → `sem-limite UI-VIT-02`
- regras: R02, R05

#### `UI-BUY-00` — visitante que tenta comprar vai ao login; organizador não compra; nenhum ingresso criado
- dado: `salvaid BV "$(fx_event --organizer org.a@catraca.test --capacity 2 --price-cents 1000 --status published --name "BUY0 $S")"`;
  `vreq UI-BUY-00-p "$WEB/eventos/$BV"` → `200` (a página é pública) e oferece a compra ao visitante: **formulário de
  compra presente** (o que a `spec.md`, seção 3, linha "Visitante", fixa) **ou** um link para o login
  (`tem UI-BUY-00-p 'href=["'"'"'][^"'"'"']*/entrar'` ≥ 1)
- quando: `rm -f "$TMPD/vis.jar"; comprar vis UI-BUY-00-v "$BV" 4000000000000001` (a tentativa de compra pelo POST
  direto: prova do guard, vale com qualquer das duas páginas)
- então:
  - **guard de visitante**; `seguir vis UI-BUY-00-v UI-BUY-00-v3` → `200`, com `tem UI-BUY-00-v3 "$(attr name email)"` ≥ 1
    e `tem UI-BUY-00-v3 "$(attr name password)"` ≥ 1 (a página de login; o `action` exato não é avaliado)
  - cartão inválido também vai ao login (o guard vem antes da validação): `rm -f "$TMPD/vis.jar"; comprar vis UI-BUY-00-v2 "$BV" 123`
    → **guard de visitante**
  - se a página tem o formulário: `vreq UI-BUY-00-p2 "$WEB/eventos/$BV"`;
    `fpost vis UI-BUY-00-f UI-BUY-00-p2 "/eventos/$BV/comprar" cardNumber=4000000000000001` → **guard de visitante**
    (o navegador do visitante envia o formulário e cai no login); se a página tem só o link, `seguir` não se aplica e
    o link já leva a `/entrar`
  - `tc "$BV"` → `0|0`; `seats "$BV"` → `2`
  - organizador: `comprar orga UI-BUY-00-o "$BV" 4000000000000001` → **compra barrada**; `tc "$BV"` → `0|0`
  - visitante em Meus ingressos: `vreq UI-BUY-00-m "$WEB/meus-ingressos"` → **guard de visitante**
- evidência esperada: `.h`/`.html`/`.corpo` das requisições, saídas de `locpath`, `tc`, `seats` em `UI-BUY-00.txt`; por último `fim_item UI-BUY-00` → `sem-limite UI-BUY-00`
- regras: R06

#### `UI-BUY-01` — passo 5: conta criada pela interface compra com final 0001; pendente e, recarregando, confirmado em até 5 s
- dado:
  `salvaid B1 "$(fx_event --organizer org.a@catraca.test --capacity 2 --price-cents 10000 --status published --name "BUY1 $S" --venue "Sala B1 $S" --starts-at "$D30:00-03:00")"`;
  `salva P5 "p5-$S@example.com"`; `cadastrar p5 "Pessoa P5 $S" "$P5" "senha-p5-$S"` → `3xx`;
  `psql_q "select role from users where email = '$P5'"` → `participant`;
  `req p5 UI-BUY-01-m0 "$WEB/meus-ingressos"` → `200` e `codigos UI-BUY-01-m0 | grep -c .` → `0` (conta nova, sem
  ingressos); `pagina p5 UI-BUY-01-0 "$B1"` → `200` e **formulário de compra presente**
- quando (uma chamada, nesta ordem, sem pausa): `marca`;
  `fcomprar p5 UI-BUY-01-a UI-BUY-01-0 "$B1" cardNumber=4000000000000001`; `seguir p5 UI-BUY-01-a UI-BUY-01-b`;
  `el`; `codigos UI-BUY-01-b`; `rotulo UI-BUY-01-b "$(codigos UI-BUY-01-b)"`
- então:
  - **compra aceita** (não imprime `SEM-FORM`)
  - `seguir` → `200`; `codigos UI-BUY-01-b` → exatamente uma linha; `rotulo` → `pendente`, valendo quando o `el`
    impresso é ≤ 1 (menos de 2 s desde antes da compra: a resposta mais rápida do gateway leva 2 s). `el` ≥ 2 com a
    compra respondida em menos de 2000 ms: **execução inválida** (critérios comuns)
  - `salvaid CB1 "$(codigos UI-BUY-01-b)"`; `tweb "$B1" "$P5"` → exatamente uma linha `<id>|<CB1>|<status>|10000|web`,
    com `<status>` `pending` ou `confirmed`; `salvaid TB1 "$(ult "$B1" "$P5" 1)"`
  - recarregando: `salva T_REF "$T_RESP"`; `espera_rotulo p5 UI-BUY-01-c "$CB1" confirmado 5` → sem `ESTOUROU` (até
    5 s da resposta da compra, consultando a cada 1 s); `linha UI-BUY-01-c "$CB1" | grep -Fc -- "BUY1 $S"` → `1`
  - na API, campo a campo: `tcampos "$TB1"` → exatamente
    `ticketId=<TB1>|code=<CB1>|eventId=<B1>|status=confirmed|checkedIn=false`
  - `seats "$B1"` → `1`; `tc "$B1"` → `1|1`
- evidência esperada: saídas em ordem (com `el` e `t=`), `.h`/`.html`/`.corpo`/`.ms` da compra, as páginas de Meus
  ingressos, `tweb`, `tcampos` em `UI-BUY-01.txt` (screenshot opcional de Meus ingressos com `confirmado`); por último `fim_item UI-BUY-01` → `sem-limite UI-BUY-01`
- regras: R06, R08, R09

#### `UI-BUY-02` — cartão fora de 16 dígitos é rejeitado sem criar ingresso
- dado: `salvaid B2 "$(fx_event --organizer org.a@catraca.test --capacity 2 --price-cents 1000 --status published --name "BUY2 $S")"`;
  página limpa `pagina par UI-BUY-02-0 "$B2"` → `200`, **formulário de compra presente**, `has UI-BUY-02-0 "BUY2 $S"` ≥ 1
  e `[ -s "$EV/UI-BUY-02-0.html" ] && echo nao-vazia` → `nao-vazia` (sem página limpa válida o `novas` não compara nada)
- quando: cada tentativa isolada, `fcomprar par UI-BUY-02-<k> UI-BUY-02-0 "$B2" "cardNumber=<valor>"`, com:
  `a` `123`; `b` `400000000000001` (15 dígitos); `c` `40000000000000011` (17); `d` `400000000000000a`; `e` vazio
  (`cardNumber=`); e `g`, sem o campo:
  `req par UI-BUY-02-g -H 'Content-Type: application/x-www-form-urlencoded' --data-binary 'x=1' "$WEB/eventos/$B2/comprar"`
- então:
  - as seis **compra rejeitada com mensagem**: cada resposta ainda é a página do evento (`has UI-BUY-02-<k> "BUY2 $S"`
    ≥ 1) e `novas UI-BUY-02-<k> UI-BUY-02-0` ≥ 1 linha cada
  - `tc "$B2"` → `0|0`; `psql_q "select count(*) from gateway_requests g join tickets t on t.id = g.ticket_id where t.event_id = '$B2'"`
    → `0`; `seats "$B2"` → `2`
  - controle: `fcomprar par UI-BUY-02-ok UI-BUY-02-0 "$B2" cardNumber=4000000000000001` → **compra aceita**;
    `tc "$B2"` → `1|1`
- evidência esperada: `.h`/`.html`/`.corpo` das sete tentativas, saída de `novas`, `tc`, consulta e `seats` em
  `UI-BUY-02.txt`; por último `fim_item UI-BUY-02` → `sem-limite UI-BUY-02`
- regras: R06

#### `UI-BUY-03` — cartão recusado: compra nasce pendente, vira recusado em até 5 s e a vaga volta à vitrine
- dado: `salvaid B3 "$(fx_event --organizer org.a@catraca.test --capacity 1 --price-cents 2000 --status published --name "BUY3 $S")"`;
  `pagina par UI-BUY-03-0 "$B3"` → `200` e **formulário de compra presente**
- quando (uma chamada, nesta ordem, sem pausa): `marca`;
  `fcomprar par UI-BUY-03-a UI-BUY-03-0 "$B3" cardNumber=4000000000000002`; `seats "$B3"`;
  `vreq UI-BUY-03-e "$WEB/eventos/$B3"`; `el`
- então:
  - **compra aceita**; `seats` → `0` e `has UI-BUY-03-e 'Ingressos esgotados'` ≥ 1, valendo quando o `el` impresso
    (depois das duas leituras) é ≤ 1; `el` ≥ 2 com a compra respondida em menos de 2000 ms: **execução inválida**
  - `salvaid C3 "$(ult "$B3" participante@catraca.test 2)"`; `salva T_REF "$T_RESP"`;
    `espera_rotulo par UI-BUY-03-m "$C3" recusado 5` → sem `ESTOUROU`
  - a vaga volta: `seats "$B3"` → `1`; `vreq UI-BUY-03-p "$WEB/eventos/$B3"` → **formulário de compra presente** e
    `has UI-BUY-03-p 'Ingressos esgotados'` → `0`; `vreq UI-BUY-03-l "$WEB/"`: `casa UI-BUY-03-l "$B3" "$(rvagas 1)"` →
    `1` e `trecho UI-BUY-03-l "$B3" | grep -Fc -- 'Ingressos esgotados'` → `0`
  - `tweb "$B3" participante@catraca.test` → exatamente uma linha `<id>|<C3>|declined|2000|web`; `tc "$B3"` → `1|0`
  - outro final: `comprar par UI-BUY-03-b "$B3" 4000000000009999` → **compra aceita**;
    `salvaid C3B "$(ult "$B3" participante@catraca.test 2)"`; `salva T_REF "$T_RESP"`; `espera_rotulo par UI-BUY-03-m2 "$C3B" recusado 5` →
    sem `ESTOUROU`; `seats "$B3"` → `1`; `tc "$B3"` → `2|0`
- evidência esperada: saídas em ordem (com `el` e `t=`), `.h`/`.html`/`.corpo`/`.ms`, `trecho`, `tweb` e `tc` em
  `UI-BUY-03.txt`; por último `fim_item UI-BUY-03` → `sem-limite UI-BUY-03`
- regras: R05, R06, R08

#### `UI-ESG-01` — sem vaga, `Ingressos esgotados` no lugar da compra, na página e na vitrine
- dado: `salvaid G1 "$(fx_event --organizer org.a@catraca.test --capacity 1 --price-cents 3000 --status published --name "ESG1 $S" --venue "Sala G1 $S")"`;
  `salvaid G2 "$(fx_event --organizer org.a@catraca.test --capacity 3 --price-cents 3000 --status published --name "ESG2 $S")"`;
  `marca`; `buy "$G1" esg1-$S@example.com 4000000000000001` → `202`
  (`salvaid TG1 "$(jget ticketId < "$TMPD/r.json")"`); `wait_status "$TG1" confirmed 10` → sem `ESTOUROU`;
  `seats "$G1"` → `0`
- quando: `vreq UI-ESG-01-p "$WEB/eventos/$G1"`
- então:
  - `200`; `has UI-ESG-01-p 'Ingressos esgotados'` ≥ 1; **formulário de compra ausente**; `has UI-ESG-01-p "ESG1 $S"`
    ≥ 1 (o evento continua visível)
  - participante logado vê o mesmo: `pagina par UI-ESG-01-pp "$G1"` → `200`, `Ingressos esgotados` ≥ 1, **formulário
    de compra ausente**
  - vitrine: `vreq UI-ESG-01-l "$WEB/"`; `casa UI-ESG-01-l "$G1" "ESG1 $S"` → `1`;
    `trecho UI-ESG-01-l "$G1" | grep -Fc -- 'Ingressos esgotados'` → `1`
  - controle com vaga: `trecho UI-ESG-01-l "$G2" | grep -Fc -- 'Ingressos esgotados'` → `0` e
    `casa UI-ESG-01-l "$G2" "$(rvagas 3)"` → `1`; `vreq UI-ESG-01-p2 "$WEB/eventos/$G2"` → **formulário de compra
    presente** e `has UI-ESG-01-p2 'Ingressos esgotados'` → `0`
- evidência esperada: `.h`/`.html` das páginas, saída de `trecho` dos dois cards, `tem`, `has` e `seats` em
  `UI-ESG-01.txt` (screenshot opcional); por último `fim_item UI-ESG-01` → `sem-limite UI-ESG-01`
- regras: R05, R07

#### `UI-ESG-02` — tentativa que perde a última vaga (página aberta antes) recebe `Ingressos esgotados`
- dado: `salvaid G3 "$(fx_event --organizer org.a@catraca.test --capacity 1 --price-cents 3000 --status published --name "ESG3 $S")"`;
  página aberta **com vaga**: `pagina par UI-ESG-02-0 "$G3"` → `200` e **formulário de compra presente**; depois, a
  última vaga vai pela API: `buy "$G3" esg3-$S@example.com 4000000000000001` → começa com `202`; `tc "$G3"` → `1|1`
- quando: `fcomprar par UI-ESG-02-a UI-ESG-02-0 "$G3" cardNumber=4000000000000001` (o formulário da página aberta antes)
- então:
  - **esgotado** (não imprime `SEM-FORM`); `tc "$G3"` → `1|1`; `tweb "$G3" participante@catraca.test` → vazio
  - por POST direto também: `comprar par UI-ESG-02-b "$G3" 4000000000000003` → **esgotado**; `tc "$G3"` → `1|1`
  - recarregando: `pagina par UI-ESG-02-c "$G3"` → `200`, `Ingressos esgotados` ≥ 1, **formulário de compra ausente**
- evidência esperada: `.h`/`.html`/`.corpo` da página aberta e das duas tentativas, saídas de `tc` e `tweb` em
  `UI-ESG-02.txt`; por último `fim_item UI-ESG-02` → `sem-limite UI-ESG-02`
- regras: R07

#### `UI-ESG-03` — 12 compras simultâneas na vitrine com 2 vagas: 2 entram, 10 recebem `Ingressos esgotados`
- dado: `salvaid G4 "$(fx_event --organizer org.a@catraca.test --capacity 2 --price-cents 1000 --status published --name "ESG4 $S")"`;
  script gravado em arquivo, sem recuo (o jar do participante só é lido, nunca gravado):

```sh
cat > "$TMPD/esg3.sh" <<'EOF'
seq 12 | xargs -P 12 -I{} curl -s --max-time 10 -b "$TMPD/par.jar" -D "$EV/UI-ESG-03-{}.h" -o "$EV/UI-ESG-03-{}.html" -w "%{http_code}\n" --data-urlencode "cardNumber=4000000000000001" "$WEB/eventos/$G4/comprar" | sort | uniq -c
EOF
```

- quando: `rm -f "$EV"/UI-ESG-03-*.h "$EV"/UI-ESG-03-*.html`; `bg esg3 sh "$TMPD/esg3.sh"`; `espera esg3 60`
- então:
  - `espera` → `exit=0` dentro de 60 s
  - tabela por resposta:
    `for i in $(seq 12); do printf '%s %s %s\n' "$(st UI-ESG-03-$i)" "$(locpath UI-ESG-03-$i)" "$(has UI-ESG-03-$i 'Ingressos esgotados' 2>/dev/null)"; done > "$EV/UI-ESG-03.tab"`
    - `awk '$1 ~ /^3/ && $2 == "/meus-ingressos"' "$EV/UI-ESG-03.tab" | awk 'END{print NR}'` → `2`
    - `awk '$1 !~ /^3/ { if ($1 ~ /^(200|4[0-9][0-9])$/ && $1 != "401" && $1 != "403" && $1 != "404" && $NF >= 1) e++; else x++ } END { print "esgotado=" e+0, "outros=" x+0 }' "$EV/UI-ESG-03.tab"`
      → `esgotado=10 outros=0`
  - `tc "$G4"` → `2|2`; `tweb "$G4" participante@catraca.test | awk 'END{print NR}'` → `2`
  - `psql_q "select count(*) from events where id = '$G4' and occupied > capacity"` → `0`
- evidência esperada: `_esg3.txt`, `UI-ESG-03.tab`, os `.h`/`.html` das 12 respostas e as consultas em
  `UI-ESG-03.txt`; por último `fim_item UI-ESG-03` → `sem-limite UI-ESG-03`
- regras: R07

#### `UI-MEUS-01` — Meus ingressos mostra evento, rótulo exato e código de cada ingresso do participante, e só os dele
- dado:
  `salvaid M1 "$(fx_event --organizer org.a@catraca.test --capacity 3 --price-cents 4550 --status published --name "MEUS1 $S")"`;
  `salvaid M2 "$(fx_event --organizer org.a@catraca.test --capacity 3 --price-cents 1000 --status published --name "MEUS2 $S")"`;
  `pagina par UI-MEUS-01-0 "$M1"`; `pagina par UI-MEUS-01-1 "$M2"`; `marca`;
  `fcomprar par UI-MEUS-01-a UI-MEUS-01-0 "$M1" cardNumber=4000000000000001` → **compra aceita**;
  `fcomprar par UI-MEUS-01-b UI-MEUS-01-1 "$M2" cardNumber=4000000000000003` → **compra aceita** (pendente por ≥ 30 s);
  `salvaid CM1 "$(ult "$M1" participante@catraca.test 2)"`; `salvaid CM2 "$(ult "$M2" participante@catraca.test 2)"`;
  compra pela API com o e-mail do participante: `buy "$M1" participante@catraca.test 4000000000000001` → `202`
  (`salvaid CMA "$(jget code < "$TMPD/r.json")"`)
- quando: `espera_rotulo par UI-MEUS-01-m "$CM1" confirmado 10` (consultando a cada 1 s)
- então:
  - sem `ESTOUROU`; `st UI-MEUS-01-m` → `200`; `Content-Type` começa com `text/html`; `Cache-Control` contém `no-store`
  - `linha UI-MEUS-01-m "$CM1" | grep -Fc -- "MEUS1 $S"` → `1` e `rotulo UI-MEUS-01-m "$CM1"` → `confirmado`
  - `linha UI-MEUS-01-m "$CM2" | grep -Fc -- "MEUS2 $S"` → `1` e `rotulo UI-MEUS-01-m "$CM2"` → `pendente`
  - compra da API não é vinculada à conta, mesmo com o mesmo e-mail: `has UI-MEUS-01-m "$CMA"` → `0`
  - códigos batem com o banco: `tweb "$M1" participante@catraca.test` → exatamente uma linha `<id>|<CM1>|confirmed|4550|web`;
    `tweb "$M2" participante@catraca.test` → exatamente uma linha `<id>|<CM2>|pending|1000|web`
  - só os dele: `codigos UI-MEUS-01-m > "$TMPD/m1.cod"`;
    `psql_q "select count(*) from tickets t left join users u on u.id = t.user_id where t.code in $(sqlin < "$TMPD/m1.cod") and coalesce(u.email, '-') <> 'participante@catraca.test'"`
    → `0`; `psql_q "select count(*) from tickets where code in $(sqlin < "$TMPD/m1.cod")"` igual a
    `psql_q "select count(*) from tickets t join users u on u.id = t.user_id where u.email = 'participante@catraca.test'"`
    (a página lista todos os ingressos da conta e nenhum outro)
  - visitante: `vreq UI-MEUS-01-v "$WEB/meus-ingressos"` → **guard de visitante** e `semdados UI-MEUS-01-v "$CM1"` →
    `0`; organizador: `req orga UI-MEUS-01-o "$WEB/meus-ingressos"` → status não `5xx` e
    `semdados UI-MEUS-01-o "$CM1" "$CM2" "MEUS1 $S" "MEUS2 $S"` → todos `0`
- evidência esperada: `.h`/`.html` de Meus ingressos, saídas de `linha`, `rotulo`, `tweb`, `m1.cod` e consultas em
  `UI-MEUS-01.txt` (screenshot opcional); por último `fim_item UI-MEUS-01` → `sem-limite UI-MEUS-01`
- regras: R09

## E2E
**Modo de verificação:** cenário com vitrine, Meus ingressos, área do organizador, API de parceiros, painel e banco,
na ordem descrita, com esperas medidas a partir de `T_REF`.

#### `E2E-MEUS-01` — duas contas criadas pela interface: cada uma vê em Meus ingressos só os próprios ingressos (CX-07)
- dado: `salvaid K7 "$(fx_event --organizer org.a@catraca.test --capacity 5 --price-cents 2000 --status published --name "CX7 $S")"`;
  `salva PA "cx7a-$S@example.com"`; `salva PB "cx7b-$S@example.com"`
- quando:
  1. `cadastrar pa "Ana CX7 $S" "$PA" "senha-a-$S"` e `cadastrar pb "Bia CX7 $S" "$PB" "senha-b-$S"`
  2. `marca`; `pagina pa E2E-MEUS-01-a0 "$K7"`; `fcomprar pa E2E-MEUS-01-a1 E2E-MEUS-01-a0 "$K7" cardNumber=4000000000000001`;
     `fcomprar pa E2E-MEUS-01-a2 E2E-MEUS-01-a0 "$K7" cardNumber=4000000000000002`
  3. `pagina pb E2E-MEUS-01-b0 "$K7"`; `fcomprar pb E2E-MEUS-01-b1 E2E-MEUS-01-b0 "$K7" cardNumber=4000000000000001`
  4. compra pela API com o e-mail de Ana: `buy "$K7" "$PA" 4000000000000001` → `202`
     (`salvaid CKA "$(jget code < "$TMPD/r.json")"`)
  5. `salvaid CA1 "$(tweb "$K7" "$PA" | sed -n 1p | cut -d'|' -f2)"`; `salvaid CA2 "$(tweb "$K7" "$PA" | sed -n 2p | cut -d'|' -f2)"`;
     `salvaid CB1 "$(ult "$K7" "$PB" 2)"`
  6. `espera_rotulo pa E2E-MEUS-01-ma "$CA1" confirmado 15`; `espera_rotulo pa E2E-MEUS-01-ma "$CA2" recusado 15`;
     `espera_rotulo pb E2E-MEUS-01-mb "$CB1" confirmado 15`
- então:
  - passo 1: as duas `3xx`; `psql_q "select email||'|'||role from users where email in ('$PA','$PB') order by email"` →
    `<PA>|participant` e `<PB>|participant`
  - passos 2 e 3: as três **compra aceita**
  - passo 6: nenhum `ESTOUROU` (até 15 s de `T_REF`, consultando a cada 1 s)
  - Ana vê só os dela: `semdados E2E-MEUS-01-ma "$CB1" "$CKA" "Bia CX7 $S"` → todos `0`;
    `psql_q "select coalesce(string_agg(code, ' ' order by code), '-') from tickets where code in $(codigos E2E-MEUS-01-ma | sqlin)"`
    → exatamente `CA1` e `CA2` em ordem alfabética, separados por espaço
  - Bia vê só o dela: `semdados E2E-MEUS-01-mb "$CA1" "$CA2" "$CKA" "Ana CX7 $S"` → todos `0`;
    a mesma consulta com `codigos E2E-MEUS-01-mb` → exatamente `<CB1>`; `linha E2E-MEUS-01-mb "$CB1" | grep -Fc -- "CX7 $S"` → `1`
  - `tc "$K7"` → `4|3` (dois de Ana na vitrine, um de Bia, um da API; a recusa de Ana liberou a vaga)
- evidência esperada: `.h`/`.html` dos cadastros, das compras e das duas páginas de Meus ingressos, saídas de
  `espera_rotulo`, `semdados`, consultas e `tc` em `E2E-MEUS-01.txt` (screenshot opcional das duas páginas); por último `fim_item E2E-MEUS-01` → `sem-limite E2E-MEUS-01`
- regras: R09

#### `E2E-ESTOQUE-01` — vitrine e API dividem a lotação 2; esgotado nos dois canais; recusa devolve a vaga à vitrine (CX-08; passo 7)
- dado: `salvaid Q8 "$(fx_event --organizer org.a@catraca.test --capacity 2 --price-cents 10000 --status published --name "CX8 $S" --venue "Sala CX8 $S")"`;
  `pagina par E2E-ESTOQUE-01-0 "$Q8"` → `200` e **formulário de compra presente**
- quando (passos 1 a 5 numa chamada; o 6 pode ir para outra, com o tempo contado de `T_API` no `env.sh`):
  1. `fcomprar par E2E-ESTOQUE-01-w E2E-ESTOQUE-01-0 "$Q8" cardNumber=4000000000000001`; `salva T_WR "$T_RESP"`
  2. `salva T_API "$(date +%s)"`; `buy "$Q8" cx8-$S@example.com 4000000000000004` → `202`
     (`salvaid TA "$(jget ticketId < "$TMPD/r.json")"`)
  3. `salvaid CW "$(ult "$Q8" participante@catraca.test 2)"`; `salvaid TW "$(ult "$Q8" participante@catraca.test 1)"`;
     `salva T_REF "$T_WR"`; `espera_rotulo par E2E-ESTOQUE-01-m "$CW" confirmado 5` (5 s da resposta da compra da
     vitrine; `T_WR` gravado no passo 1)
  4. `tcampos "$TW"`
  5. `salva T_REF "$T_API"`; `seats "$Q8"`; `buy "$Q8" cx8b-$S@example.com 4000000000000001`;
     participante logado (passo 7 do Fluxo): `pagina par E2E-ESTOQUE-01-pp "$Q8"`; `req par E2E-ESTOQUE-01-lp "$WEB/"`;
     visitante (extra): `vreq E2E-ESTOQUE-01-p "$WEB/eventos/$Q8"`; `vreq E2E-ESTOQUE-01-l "$WEB/"`;
     `comprar par E2E-ESTOQUE-01-x "$Q8" 4000000000000001`; `tc "$Q8"`; `tkt_status "$TA"`; `el`
  6. `salva T_REF "$T_API"`; `ate 45`; `tkt_status "$TA"`; `seats "$Q8"`; `pagina par E2E-ESTOQUE-01-pp2 "$Q8"`;
     `req par E2E-ESTOQUE-01-lp2 "$WEB/"`; `vreq E2E-ESTOQUE-01-p2 "$WEB/eventos/$Q8"`;
     `vreq E2E-ESTOQUE-01-l2 "$WEB/"`; `pagina par E2E-ESTOQUE-01-1 "$Q8"`;
     `fcomprar par E2E-ESTOQUE-01-y E2E-ESTOQUE-01-1 "$Q8" cardNumber=4000000000000001`; `seats "$Q8"`; `tc "$Q8"`
- então:
  - passo 1: **compra aceita**
  - passo 3: sem `ESTOUROU` (o ingresso da vitrine fica `confirmado` em até 5 s, recarregando a cada 1 s)
  - passo 4: exatamente `ticketId=<TW>|code=<CW>|eventId=<Q8>|status=confirmed|checkedIn=false` (campo a campo)
  - passo 5 (com o `el` impresso < 29: o ingresso da API ainda pendente): `seats` → `0`; `buy` →
    `409 {"error":"sold_out"}`; para o participante logado, `E2E-ESTOQUE-01-pp` → `200`, `has … 'Ingressos esgotados'`
    ≥ 1 e **formulário de compra ausente**, e `trecho E2E-ESTOQUE-01-lp "$Q8" | grep -Fc -- 'Ingressos esgotados'` →
    `1`; o mesmo para o visitante em `E2E-ESTOQUE-01-p` e `E2E-ESTOQUE-01-l`; `E2E-ESTOQUE-01-x` **esgotado**;
    `tc` → `2|2`; `tkt_status "$TA"` → `pending`
  - passo 6: `tkt_status "$TA"` → `declined`; primeiro `seats` → `1`; para o participante, `E2E-ESTOQUE-01-pp2` →
    **formulário de compra presente** e `has … 'Ingressos esgotados'` → `0`, e `casa E2E-ESTOQUE-01-lp2 "$Q8" "$(rvagas 1)"`
    → `1` com `trecho E2E-ESTOQUE-01-lp2 "$Q8" | grep -Fc -- 'Ingressos esgotados'` → `0`; o mesmo para o visitante em
    `E2E-ESTOQUE-01-p2` e `E2E-ESTOQUE-01-l2`; `E2E-ESTOQUE-01-y` **compra aceita**;
    último `seats` → `0`; `tc` → `3|2`
- evidência esperada: saídas em ordem (com `t=` e `el`), `.h`/`.html`/`.corpo`/`.ms` das compras e das páginas, `tcampos`,
  `trecho` em `E2E-ESTOQUE-01.txt` (screenshot opcional da página com `Ingressos esgotados`); por último `fim_item E2E-ESTOQUE-01` → `sem-limite E2E-ESTOQUE-01`
- regras: R05, R06, R07, R08

#### `E2E-VIT-01` — rascunho fora, publicado dentro, preço novo na vitrine e na compra seguinte, painel, cancelado some e estorna (CX-09; passos 2, 4 e 13)
- dado: sessões `orga` e `par`
- quando (passos 1 a 6 numa chamada; 7 a 9 noutra; 10 noutra):
  1. `criar orga E2E-VIT-01-c "CX9 $S" "$D30" "Teatro CX9 $S" 5 '100,00'`; `salvaid X9 "$(evid "CX9 $S")"`
  2. `vreq E2E-VIT-01-l1 "$WEB/"`; `vreq E2E-VIT-01-p1 "$WEB/eventos/$X9"`;
     `vreq E2E-VIT-01-x "$WEB/eventos/evt_aaaaaaaaaaaa"`; `comprar par E2E-VIT-01-k1 "$X9" 4000000000000001`
  3. `gest orga E2E-VIT-01-g "$X9"`; `fpost orga E2E-VIT-01-pub E2E-VIT-01-g "/organizador/eventos/$X9/publicar"`;
     `vreq E2E-VIT-01-l2 "$WEB/"`; `vreq E2E-VIT-01-p2 "$WEB/eventos/$X9"`
  4. `pagina par E2E-VIT-01-b0 "$X9"`; `fcomprar par E2E-VIT-01-b1 E2E-VIT-01-b0 "$X9" cardNumber=4000000000000001`;
     `salvaid C91 "$(ult "$X9" participante@catraca.test 2)"`; `salva T_REF "$T_RESP"`; `espera_rotulo par E2E-VIT-01-m1 "$C91" confirmado 5`
  5. `gest orga E2E-VIT-01-g2 "$X9"`; `fpost orga E2E-VIT-01-ed E2E-VIT-01-g2 "/organizador/eventos/$X9/editar" 'price=150,00'`;
     `vreq E2E-VIT-01-l3 "$WEB/"`; `vreq E2E-VIT-01-p3 "$WEB/eventos/$X9"`
  6. `pagina par E2E-VIT-01-b2 "$X9"`; `fcomprar par E2E-VIT-01-b3 E2E-VIT-01-b2 "$X9" cardNumber=4000000000000001`;
     `salvaid C92 "$(ult "$X9" participante@catraca.test 2)"`; `salva T_REF "$T_RESP"`; `espera_rotulo par E2E-VIT-01-m2 "$C92" confirmado 5`
  7. `marca; salva T_P "$T_REF"`; `comprar par E2E-VIT-01-b4 "$X9" 4000000000000003`;
     `salvaid C93 "$(ult "$X9" participante@catraca.test 2)"`; `salvaid TC93 "$(ult "$X9" participante@catraca.test 1)"`;
     `espera_painel orga E2E-VIT-01-d1 "$X9" 'Confirmados=2|Pendentes=1|Check-ins=0|Vagas disponíveis=2|Receita=R$ 250,00|Estornados=0' 5`
  8. `el` (< 29: `C93` ainda pendente); `gest orga E2E-VIT-01-g3 "$X9"`; `salva T_REF "$(date +%s)"`;
     `fpost orga E2E-VIT-01-canc E2E-VIT-01-g3 "/organizador/eventos/$X9/cancelar"`;
     `espera_rotulo par E2E-VIT-01-m3 "$C91" estornado 10`; `espera_rotulo par E2E-VIT-01-m3 "$C92" estornado 10`;
     `espera_rotulo par E2E-VIT-01-m3 "$C93" cancelado 10`
  9. `vreq E2E-VIT-01-l4 "$WEB/"`; `vreq E2E-VIT-01-p4 "$WEB/eventos/$X9"`; `vreq E2E-VIT-01-x2 "$WEB/eventos/evt_aaaaaaaaaaaa"`;
     `comprar par E2E-VIT-01-k2 "$X9" 4000000000000001`; `gest orga E2E-VIT-01-d2 "$X9"`
  10. `salva T_REF "$T_P"`; `ate 45`; `req par E2E-VIT-01-m9 "$WEB/meus-ingressos"`
- então:
  - passo 1: **aceito**; `psql_q "select status||'|'||price_cents from events where id = '$X9'"` → `draft|10000`
  - passo 2 (rascunho fora da vitrine): `semdados E2E-VIT-01-l1 "CX9 $S" "Teatro CX9 $S" "$X9"` → todos `0`;
    `p1` **não disponível** (`mesma E2E-VIT-01-p1 "$X9" E2E-VIT-01-x evt_aaaaaaaaaaaa` → `iguais status=4xx`;
    `semdados E2E-VIT-01-p1 "CX9 $S" "Teatro CX9 $S"` → `0`); `k1` **compra barrada** com `tc "$X9"` → `0|0`
  - passo 3: publicar **aceito**; `casa E2E-VIT-01-l2 "$X9"` com `"CX9 $S"`, `"Teatro CX9 $S"`, `"$(rdata "$D30")"`,
    `"$(rpreco 100,00)"`, `"$(rvagas 5)"` → `1` cada; `p2` → `200` e **formulário de compra presente**
  - passo 4: **compra aceita**; sem `ESTOUROU`
  - passo 5: editar **aceito**; `psql_q "select price_cents from events where id = '$X9'"` → `15000`;
    `casa E2E-VIT-01-l3 "$X9" "$(rpreco 150,00)"` → `1` e `casa E2E-VIT-01-l3 "$X9" "$(rpreco 100,00)"` → `0`;
    `texto E2E-VIT-01-p3 | grep -Ec -- "$(rpreco 150,00)"` → `1` e `texto E2E-VIT-01-p3 | grep -Ec -- "$(rpreco 100,00)"` → `0`
  - passo 6: **compra aceita**; sem `ESTOUROU`; `tweb "$X9" participante@catraca.test | cut -d'|' -f4` → `10000` e
    `15000`, nessa ordem (o preço novo vale para a compra seguinte, o antigo fica no ingresso anterior)
  - passo 7: **compra aceita**; `espera_painel` → `painel ok` (até 5 s, consultando a cada 1 s): a vitrine conta no
    painel e a Receita soma o preço vigente em cada compra
  - passo 8: `el` impresso < 29; cancelar **aceito**; nenhum `ESTOUROU` (em até 10 s, consultando a cada 1 s: os dois
    confirmados aparecem `estornado` e o pendente `cancelado` em Meus ingressos)
  - passo 9 (cancelado some): `semdados E2E-VIT-01-l4 "CX9 $S" "$X9"` → `0`; `p4` **não disponível**
    (`mesma E2E-VIT-01-p4 "$X9" E2E-VIT-01-x2 evt_aaaaaaaaaaaa` → `iguais status=4xx`); `k2` **compra barrada** com
    `tc "$X9"` → `3|0`; regressão da F04 (painel de evento cancelado, com as vendas da vitrine): `painel E2E-VIT-01-d2` →
    `Confirmados=0|Pendentes=0|Check-ins=0|Vagas disponíveis=0|Receita=R$ 0,00|Estornados=2`
  - passo 10: `rotulo E2E-VIT-01-m9 "$C93"` → `cancelado`; `rotulo … "$C91"` e `rotulo … "$C92"` → `estornado`;
    na API, a resposta tardia do gateway não mudou nada: `tkt_status "$TC93"` → `cancelled`
- evidência esperada: saídas em ordem (com `t=` e `el`), `.h`/`.html`/`.corpo` de todas as requisições, `trecho` do card
  nos passos 3 e 5, `painel`, `tweb`, `tc` e consultas em `E2E-VIT-01.txt` (screenshot opcional da vitrine com o preço
  novo e de Meus ingressos com `estornado`); por último `fim_item E2E-VIT-01` → `sem-limite E2E-VIT-01`
- regras: R02, R11, R12
