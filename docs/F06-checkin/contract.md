# Contrato: F06 Check-in

> Não se edita depois de avaliado. Mudou o comportamento prometido: nova versão do contrato e nova avaliação.

## Pré-requisitos
- **Sessão de shell (cada chamada de Bash começa em shell novo):** no início da avaliação, `W=$(mktemp -d)`
  (fora do repositório) e um arquivo `"$W/env.sh"` com `export W="$W" RAIZ=<raiz do repositório> EV=<pasta de
  evidências> TMPD="$W"`. **Todo item e toda chamada começam com** `. <caminho literal>/env.sh && cd "$RAIZ"`.
  Todo valor descoberto durante a avaliação (`WEB`, `API`, `PROJECT`, `KEY`, `S`, ids, códigos, `T_*`, `T0_*`) vai
  para o `env.sh` com `salva NOME valor` (ou `export` + `>> "$W/env.sh"`); nunca fica só numa variável do shell.
- **Sufixo único** (para não depender do estado do banco): `echo "export S=$(date +%s)" >> "$W/env.sh"` uma vez,
  no início. Todo nome de evento criado por este contrato contém `$S`; toda consulta ao banco filtra pelos ids
  criados no próprio item (nunca por contagem global).
- **Funções de apoio** (POSIX `sh`; valem em bash e zsh, Linux e macOS). Acrescentar ao `env.sh` uma vez,
  literalmente; o bloco começa na coluna 0 (o `EOF` final não pode ter recuo):

```sh
cat >> "$W/env.sh" <<'EOF'
# lim <s> <comando…>: limite real de tempo; depois de <s> s anota em $EV/_limites.txt e mata o comando E os descendentes (_mata, recursivo por pgrep -P).
_mata() { for _c in $(pgrep -P "$1" 2>/dev/null); do _mata "$_c"; done; kill "$1" 2>/dev/null; }
lim() { _ls=$1; shift; "$@" & _lp=$!; ( sleep "$_ls"; if kill -0 "$_lp" 2>/dev/null; then echo "LIMITE ${_ls}s: $*" >> "$EV/_limites.txt"; _mata "$_lp"; fi ) </dev/null >/dev/null 2>&1 & _lw=$!; wait "$_lp"; _lr=$?; kill "$_lw" 2>/dev/null; return $_lr; }
# salva <NOME> <valor>: exporta e grava no env.sh; recusa (retorno 1, "VALOR INVÁLIDO") valor vazio, "ausente…", "…FALHOU…", "SEM-…", "ID …",
# "VALOR…", "undefined", "null", com quebra de linha ou aspas simples. salva_evt / salva_tkt: o mesmo, exigindo prefixo evt_ / tkt_.
salva() { _sv=$2; case "$_sv" in ''|ausente*|*FALHOU*|SEM-*|ID\ *|VALOR*|undefined|null|*\'*) echo "VALOR INVÁLIDO para $1: '$_sv'"; return 1;; esac; if [ "$(printf '%s' "$_sv" | wc -l)" -gt 0 ]; then echo "VALOR INVÁLIDO para $1 (várias linhas)"; return 1; fi; eval "export $1=\$_sv"; printf "export %s='%s'\n" "$1" "$_sv" >> "$W/env.sh"; }
salva_evt() { case "$2" in evt_?*) salva "$1" "$2";; *) echo "VALOR INVÁLIDO para $1 (esperado evt_…): '$2'"; return 1;; esac; }
salva_tkt() { case "$2" in tkt_?*) salva "$1" "$2";; *) echo "VALOR INVÁLIDO para $1 (esperado tkt_…): '$2'"; return 1;; esac; }
# marca: T_REF = agora, gravado no env.sh (usar imediatamente antes da ação de referência).
marca() { salva T_REF "$(date +%s)"; }
psql_q() { lim 30 docker compose exec -T -e PGOPTIONS='-c statement_timeout=30000' db psql -U catraca -d catraca -tA -c "$1"; }
# req <persona> <base> <args do curl…>: cookie jar da persona; cabeçalhos em $EV/<base>.h, corpo em $EV/<base>.html (apagados antes);
# imprime o status; sem resposta imprime "SEM-RESPOSTA" e retorna 1. Nunca segue redirecionamento.
req() { _rp=$1; _rb=$2; shift 2; rm -f "$EV/$_rb.h" "$EV/$_rb.html"; curl -s --max-time 10 -c "$TMPD/$_rp.jar" -b "$TMPD/$_rp.jar" -D "$EV/$_rb.h" -o "$EV/$_rb.html" "$@"; _rs=$(tr -d '\r' < "$EV/$_rb.h" 2>/dev/null | awk 'NR==1{print $2}'); if [ -z "$_rs" ]; then echo "SEM-RESPOSTA"; return 1; fi; touch "$EV/$_rb.html"; echo "$_rs"; }
hdr() { tr -d '\r' < "$EV/$1.h" | grep -i "^$2:" | sed 's/^[^:]*: *//'; }
loc() { _l=$(hdr "$1" Location | head -n 1); case "$_l" in "$WEB"*) _l=${_l#"$WEB"};; esac; printf '%s\n' "$_l"; }
locpath() { loc "$1" | sed 's/[?#].*$//'; }
seguir() { req "$1" "$3" "$WEB$(loc "$2")"; }
st() { tr -d '\r' < "$EV/$1.h" | awk 'NR==1{print $2}'; }
attr() { echo "$1=[\"']$2[\"']"; }
has() { grep -F -c -- "$2" "$EV/$1.html"; }
tem() { grep -E -c -- "$2" "$EV/$1.html"; }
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
# compra <VAR_ID> <VAR_COD> <evento> <email> <cartão>: compra pela API; exige 202, ticketId tkt_… (salva_tkt) e code não vazio (só [A-Za-z0-9_-]);
# grava os dois com salva e imprime "202 <VAR_ID>=… <VAR_COD>=…"; senão "COMPRA-FALHOU …" e retorno 1.
compra() { _cr=$(buy "$3" "$4" "$5"); case "$_cr" in 202*) ;; *) echo "COMPRA-FALHOU $_cr"; return 1;; esac; _ci=$(jget ticketId < "$TMPD/r.json" 2>/dev/null); _cc=$(jget code < "$TMPD/r.json" 2>/dev/null); case "$_cc" in ''|undefined|null|*[!A-Za-z0-9_-]*) echo "COMPRA-FALHOU id=$_ci code=$_cc"; return 1;; esac; salva_tkt "$1" "$_ci" && salva "$2" "$_cc" && echo "202 $1=$_ci $2=$_cc"; }
# el: segundos desde T_REF; T_REF vazio ou não numérico → "T_REF INVÁLIDO" e retorno 1 (ate e wait_status param junto).
el() { case "$T_REF" in ''|*[!0-9]*) echo "T_REF INVÁLIDO: '$T_REF'" >&2; return 1;; esac; echo $(( $(date +%s) - T_REF )); }
ate() { el >/dev/null || return 1; while [ "$(el)" -lt "$1" ]; do sleep 1; done; }
wait_status() { el >/dev/null || return 1; while :; do _ws=$(tkt_status "$1"); _we=$(el); if [ "$_ws" = "$2" ]; then echo "$1 status=$_ws t=${_we}s"; return 0; fi; if [ "$_we" -ge "$3" ]; then echo "$1 status=$_ws t=${_we}s ESTOUROU"; return 1; fi; sleep 1; done; }
# entrar <persona> <email> <senha>: login com jar novo; imprime o status (aceito = 3xx).
entrar() { rm -f "$TMPD/$1.jar"; req "$1" "_entrar-$1" --data-urlencode "email=$2" --data-urlencode "password=$3" "$WEB/entrar"; }
# dia <n> [HH:MM]: data local de São Paulo (UTC-3) daqui a <n> dias → "AAAA-MM-DDTHH:MM" (padrão 21:00).
dia() { node -e 'const d=new Date(Date.now()-3*36e5+Number(process.argv[1])*864e5);console.log(d.toISOString().slice(0,10)+"T"+process.argv[2])' -- "$1" "${2:-21:00}"; }
# criar <persona> <base> <nome> <startsAt> <local> <lotação> <preço>: POST de criação de evento (F04); imprime o status.
criar() { req "$1" "$2" --data-urlencode "name=$3" --data-urlencode "startsAt=$4" --data-urlencode "venue=$5" --data-urlencode "capacity=$6" --data-urlencode "price=$7" "$WEB/organizador/eventos/novo"; }
gest() { req "$1" "$2" "$WEB/organizador/eventos/$3"; }
# evid <nome>: id do único evento com esse nome no banco; nenhum ou mais de um → "ausente(N)".
evid() { _ei=$(psql_q "select string_agg(id, ' ') from events where name = '$1'"); case "$_ei" in evt_*' '*|'') echo "ausente($_ei)";; *) printf '%s\n' "$_ei";; esac; }
# fpost <persona> <base> <base-da-página> <action> [campo=valor…]: envia o formulário <form action="<action>"> da página salva, como o navegador
# (campos e valores da página, trocando os informados); "SEM-FORM" e retorno 3 se a página não tem esse formulário. Imprime o status.
fpost() { _fp=$1; _fb=$2; _fg=$3; _fa=$4; shift 4; node -e 'const fs=require("fs");const [f,act,out,...ov]=process.argv.slice(1);const h=fs.readFileSync(f,"utf8");const dec=s=>s.replace(/&#x([0-9a-f]+);/gi,(_,x)=>String.fromCodePoint(parseInt(x,16))).replace(/&#(\d+);/g,(_,d)=>String.fromCodePoint(+d)).replace(/&quot;/g,"\"").replace(/&apos;/g,"\x27").replace(/&lt;/g,"<").replace(/&gt;/g,">").replace(/&amp;/g,"&");const at=t=>{const a={};for(const m of t.matchAll(/([a-zA-Z_:-]+)\s*=\s*("([^"]*)"|\x27([^\x27]*)\x27|([^\s>]+))/g))a[m[1].toLowerCase()]=dec(m[3]??m[4]??m[5]);return a};const path=s=>{const u=new URL(s,"http://h.invalid/");return u.pathname+u.search};let form=null;for(const m of h.matchAll(/<form\b([^>]*)>([\s\S]*?)<\/form>/gi)){if(path(at(m[1]).action??"")===act){form=m[2];break}}if(form===null){process.exit(3)}const p=new URLSearchParams();for(const m of form.matchAll(/<input\b[^>]*>/gi)){const a=at(m[0]);const ty=(a.type||"text").toLowerCase();if(!a.name||["submit","button","image","reset","file"].includes(ty))continue;if((ty==="checkbox"||ty==="radio")&&!/\schecked\b/i.test(m[0]))continue;p.append(a.name,a.value??"")}for(const m of form.matchAll(/<textarea\b([^>]*)>([\s\S]*?)<\/textarea>/gi)){const a=at(m[1]);if(a.name)p.append(a.name,dec(m[2]))}for(const m of form.matchAll(/<select\b([^>]*)>([\s\S]*?)<\/select>/gi)){const a=at(m[1]);if(!a.name)continue;const os=[...m[2].matchAll(/<option\b([^>]*)>([^<]*)/gi)];const o=os.find(x=>/\sselected\b/i.test(x[1]))??os[0];if(o)p.append(a.name,at(o[1]).value??dec(o[2]).trim())}for(const kv of ov){const i=kv.indexOf("=");p.set(kv.slice(0,i),kv.slice(i+1))}fs.writeFileSync(out,p.toString())' -- "$EV/$_fg.html" "$_fa" "$EV/$_fb.corpo" "$@" || { echo "SEM-FORM"; return 3; }; req "$_fp" "$_fb" -H 'Content-Type: application/x-www-form-urlencoded' --data-binary @"$EV/$_fb.corpo" "$WEB$_fa"; }
# painel <base>: "Confirmados=…|Pendentes=…|Check-ins=…|Vagas disponíveis=…|Receita=…|Estornados=…" lido do texto visível da página
# (valor = texto logo depois do rótulo, ou depois de "Rótulo:"); AUSENTE/AMBIGUO se o rótulo não aparece exatamente uma vez.
painel() { node -e 'const fs=require("fs");const h=fs.readFileSync(process.argv[1],"utf8");const NB=String.fromCharCode(160);const dec=s=>s.replace(/&nbsp;/gi,NB).replace(/&#x([0-9a-f]+);/gi,(_,x)=>String.fromCodePoint(parseInt(x,16))).replace(/&#(\d+);/g,(_,d)=>String.fromCodePoint(+d)).replace(/&quot;/g,"\"").replace(/&apos;/g,"\x27").replace(/&lt;/g,"<").replace(/&gt;/g,">").replace(/&amp;/g,"&");const tk=h.replace(/<(script|style)\b[\s\S]*?<\/\1>/gi," ").split(/<[^>]*>/).map(s=>dec(s).replace(/[ \t\r\n]+/g," ").trim()).filter(Boolean);const val=new RegExp("^:?[ "+NB+"]*(R\\$[ "+NB+"]?[0-9.,]+|[0-9]+)$");console.log(["Confirmados","Pendentes","Check-ins","Vagas disponíveis","Receita","Estornados"].map(l=>{const ix=[];tk.forEach((t,i)=>{if(t===l||t===l+":"||(t.startsWith(l)&&val.test(t.slice(l.length))))ix.push(i)});if(ix.length!==1)return l+"="+(ix.length?"AMBIGUO":"AUSENTE");const r=tk[ix[0]].slice(l.length).replace(/^:/,"").replace(/^ +| +$/g,"");return l+"="+(r||tk[ix[0]+1]||"")}).join("|"))' -- "$EV/$1.html"; }
# mesma <base1> <id1> <base2> <id2>: mesmo status e mesmo corpo, depois de apagar o id pedido de cada corpo.
mesma() { _m1=$(st "$1"); _m2=$(st "$3"); sed "s/$2//g" "$EV/$1.html" > "$TMPD/m1.html"; sed "s/$4//g" "$EV/$3.html" > "$TMPD/m2.html"; if [ -n "$_m1" ] && [ "$_m1" = "$_m2" ] && cmp -s "$TMPD/m1.html" "$TMPD/m2.html"; then echo "iguais status=$_m1"; else echo "DIFERENTES status=$_m1/$_m2"; fi; }
# semdados <base> <texto…>: quantas linhas do corpo contêm cada texto literal (esperado 0 para todos).
semdados() { _sb=$1; shift; for _st in "$@"; do printf '%s => %s\n' "$_st" "$(grep -F -c -- "$_st" "$EV/$_sb.html")"; done; }
# msgs <base>: qual dos cinco textos de R10 aparece no texto visível de $EV/<base>.html (tags removidas, entidades decodificadas,
# espaços colapsados): o texto, "NENHUMA" ou "VARIAS: <a> + <b>"; sem arquivo, "SEM-ARQUIVO".
msgs() { node -e 'const fs=require("fs");let h;try{h=fs.readFileSync(process.argv[1],"utf8")}catch(e){console.log("SEM-ARQUIVO");process.exit(0)}const N={aacute:"á",atilde:"ã",acirc:"â",agrave:"à",eacute:"é",ecirc:"ê",iacute:"í",oacute:"ó",otilde:"õ",ocirc:"ô",uacute:"ú",ccedil:"ç",nbsp:" ",quot:"\"",apos:"\x27",lt:"<",gt:">",amp:"&"};const dec=s=>s.replace(/&#x([0-9a-f]+);/gi,(_,x)=>String.fromCodePoint(parseInt(x,16))).replace(/&#(\d+);/g,(_,d)=>String.fromCodePoint(+d)).replace(/&([a-z]+);/gi,(m,n)=>N[n.toLowerCase()]??m);const t=dec(h.replace(/<(script|style)\b[\s\S]*?<\/\1>/gi," ").replace(/<[^>]*>/g," ")).replace(/\s+/g," ").normalize("NFC");const M=["Ingresso inválido para este evento","Evento cancelado","Ingresso não confirmado","Ingresso já utilizado","Entrada liberada"];const f=M.filter(m=>t.includes(m));console.log(f.length===0?"NENHUMA":f.length===1?f[0]:"VARIAS: "+f.join(" + "))' -- "$EV/$1.html"; }
# chk <persona> <base> <evento> <código>: abre a página de gestão (<base>-0), envia o formulário de check-in DELA como o navegador, com
# code=<código> (resposta em <base>; se 3xx, segue para <base>-s) e imprime "resp=ok|RUIM status=<POST>/<final> pagina=gestao|OUTRA msg=<msgs>".
# resp=ok: 2xx; 4xx exceto 401/403/404; ou 3xx cujo destino responde 200. pagina=gestao: a resposta final tem o formulário de check-in do evento.
_kfim() { _kf=$2; _kt=$4; case "$4" in 3??) _kt=$(seguir "$1" "$2" "$2-s"); _kf="$2-s";; esac; case "$4/$_kt" in 2??/2??|4??/4??|3??/200) _kr=ok;; *) _kr=RUIM;; esac; case "$_kt" in 401|403|404) _kr=RUIM;; esac; _kg=OUTRA; if [ "$(tem "$_kf" "$(attr action "/organizador/eventos/$3/checkin")" 2>/dev/null)" -ge 1 ] 2>/dev/null; then _kg=gestao; fi; echo "resp=$_kr status=$4/$_kt pagina=$_kg msg=$(msgs "$_kf")"; }
chk() { _kp=$1; _kb=$2; _ke=$3; _kc=$4; _k0=$(req "$_kp" "$_kb-0" "$WEB/organizador/eventos/$_ke"); if [ "$_k0" != 200 ]; then echo "resp=RUIM PAGINA-INICIAL status=$_k0"; return 1; fi; rm -f "$EV/$_kb-s.h" "$EV/$_kb-s.html"; _ks=$(fpost "$_kp" "$_kb" "$_kb-0" "/organizador/eventos/$_ke/checkin" "code=$_kc"); case "$_ks" in SEM-FORM*) echo "resp=RUIM SEM-FORM-CHECKIN"; return 3;; esac; _kfim "$_kp" "$_kb" "$_ke" "$_ks"; }
# chkp <persona> <base> <evento> <código>: POST direto do check-in (sem depender do formulário na página), mesma saída de chk.
chkp() { rm -f "$EV/$2-s.h" "$EV/$2-s.html"; _ks=$(cpost "$1" "$2" "$3" "$4"); _kfim "$1" "$2" "$3" "$_ks"; }
# cpost <persona> <base> <evento> <código>: POST direto do check-in, sem passar pela página (B, participante, visitante). Imprime o status.
cpost() { req "$1" "$2" --data-urlencode "code=$4" "$WEB/organizador/eventos/$3/checkin"; }
# ksnap <evento…>: check-in de cada ingresso dos eventos dados (evento/ingresso:checked_in_at, "-" se nulo). Id sem evt_ → "ID INVÁLIDO";
# evento pedido sem nenhuma linha no retrato → "EVENTO-AUSENTE"; consulta com erro → "CONSULTA-FALHOU" (retorno 1 nos três).
ksnap() { for _ka in "$@"; do case "$_ka" in evt_?*) ;; *) echo "ID INVÁLIDO '$_ka'"; return 1;; esac; done; _kl=$(printf "'%s'," "$@"); _ko=$(psql_q "select string_agg(event_id||'/'||id||':'||coalesce(checked_in_at::text,'-'), ',' order by event_id, id) from tickets where event_id in (${_kl%,})") || { echo "CONSULTA-FALHOU"; return 1; }; for _ka in "$@"; do case "$_ko" in *"$_ka/"*) ;; *) echo "EVENTO-AUSENTE $_ka"; return 1;; esac; done; printf '%s\n' "$_ko"; }
# ci <ingresso>: checked_in_at do ingresso (texto); id sem tkt_ → "ID INVÁLIDO", nulo → "SEM-CHECKIN" (retorno 1).
ci() { case "$1" in tkt_?*) ;; *) echo "ID INVÁLIDO '$1'"; return 1;; esac; _co=$(psql_q "select checked_in_at::text from tickets where id = '$1'") || { echo "CONSULTA-FALHOU"; return 1; }; [ -n "$_co" ] || { echo "SEM-CHECKIN"; return 1; }; printf '%s\n' "$_co"; }
# grava <arquivo> <comando…>: exige retorno 0 e saída não vazia; grava em $TMPD/<arquivo> e imprime "gravado <arquivo>"; senão "GRAVACAO-FALHOU" (retorno 1).
grava() { _gf=$1; shift; _go=$("$@") || { echo "GRAVACAO-FALHOU $_gf: $_go"; return 1; }; [ -n "$_go" ] || { echo "GRAVACAO-FALHOU $_gf (vazio)"; return 1; }; printf '%s\n' "$_go" > "$TMPD/$_gf" || { echo "GRAVACAO-FALHOU $_gf"; return 1; }; echo "gravado $_gf"; }
# igual <arquivo> <comando…>: "igual" se a saída do comando (retorno 0, não vazia) é idêntica a $TMPD/<arquivo>; senão "DIFERENTE: …" ou "FALHOU …" (retorno 1).
igual() { _qf=$1; shift; [ -s "$TMPD/$_qf" ] || { echo "FALHOU sem $_qf"; return 1; }; _qo=$("$@") || { echo "FALHOU $_qo"; return 1; }; [ -n "$_qo" ] || { echo "FALHOU vazio"; return 1; }; if printf '%s\n' "$_qo" | cmp -s - "$TMPD/$_qf"; then echo igual; else echo "DIFERENTE: $_qo"; return 1; fi; }
# chkd <ingresso>: "t" se o check-in está gravado no banco, "f" se não; "ausente" se o id não existe ou está vazio.
chkd() { [ -n "$1" ] || { echo ausente; return 1; }; _cv=$(psql_q "select case when checked_in_at is null then 'f' else 't' end from tickets where id = '$1'"); printf '%s\n' "${_cv:-ausente}"; }
# pv <base> <rótulo>: só o valor de um rótulo do painel (ex.: pv X Check-ins → 1).
pv() { painel "$1" | tr '|' '\n' | sed -n "s/^$2=//p"; }
# fim_item <ID>: "sem-limite" se nenhum lim estourou; senão "LIMITE-ESTOUROU" (o item reprova) e o arquivo vira $EV/_limites-<ID>.txt.
fim_item() { if [ -e "$EV/_limites.txt" ]; then mv "$EV/_limites.txt" "$EV/_limites-$1.txt"; echo "LIMITE-ESTOUROU $1"; return 1; fi; echo "sem-limite $1"; }
EOF
```

- **Datas e ids:** uma vez, no início: `salva D30 "$(dia 30)"`. Todo id de ingresso e código de uma compra são
  gravados pela própria `compra <VAR_ID> <VAR_COD> …` (ex.: `compra K1 CK1 "$E1" k1@example.com 4000000000000001`
  grava `K1` e `CK1`). Ids de evento vão por `salva_evt` (recusa `FIXTURE-FALHOU`, `ausente(…)` e tudo sem `evt_`). `compra`,
  `salva`, `salva_evt`, `grava` ou `ksnap` que imprime `COMPRA-FALHOU`/`VALOR INVÁLIDO`/`GRAVACAO-FALHOU`/`EVENTO-AUSENTE`/`ID
  INVÁLIDO` invalida a execução do item (refazer com nomes novos; persistindo, o item reprova).
- **Personas e sessões:** `orga` (Organizador A), `orgb` (Organizador B), `par` (Participante), com as credenciais
  do README (seção Credenciais): uma vez, depois do `up`, `entrar orga org.a@catraca.test organizador-a-123`,
  `entrar orgb org.b@catraca.test organizador-b-123`, `entrar par participante@catraca.test participante-123` →
  cada um `3xx`. Os itens reusam esses jars. O visitante usa sempre o jar `vis` apagado antes
  (`rm -f "$TMPD/vis.jar"`) e nunca faz login.
- **Formulário de check-in** (ver `spec.md`, seção 5): na página de gestão `GET /organizador/eventos/<id>`, um
  `<form>` com `action="/organizador/eventos/<id>/checkin"` e um campo `name="code"`.
- **Critérios comuns** (valem para todos os itens):
  - **check-in → `<MENSAGEM>`**: a linha de `chk` traz `resp=ok`, `pagina=gestao` e `msg=<MENSAGEM>` (exatamente
    esse texto do brief; `NENHUMA`, `VARIAS: …`, outro texto, `SEM-FORM-CHECKIN` ou `PAGINA-INICIAL` reprovam). O
    código HTTP exato não é avaliado (a spec fixa `200`; o PRD não fixa).
  - **check-in direto → `<MENSAGEM>`**: a linha de `chkp` traz `resp=ok` e `msg=<MENSAGEM>` (`pagina=` não é avaliado).
    Usado em evento cancelado, para que a regra de R10 não dependa de o campo continuar na página (ver
    "Campo em evento cancelado").
  - **campo em evento cancelado** (decisão de arquitetura, `docs/arquitetura.md` 4.10 e `spec.md` seção 3, não do
    brief: R10 também permitiria trocar o campo pela mensagem): o `GET` da página de gestão do evento cancelado tem o
    formulário de check-in (`tem <base> "$(attr action /organizador/eventos/<id>/checkin)"` ≥ 1 e
    `tem <base> "$(attr name code)"` ≥ 1) e **página sem mensagem**. Sempre num bullet próprio; nunca condiciona os
    casos de R10.
  - **página sem mensagem**: `msgs <base>` de um `GET` da página de gestão → `NENHUMA`.
  - **nada marcado**: antes, `grava <arquivo> ksnap <eventos do item>` → `gravado <arquivo>`; depois,
    `igual <arquivo> ksnap <eventos do item>` → `igual`.
  - **aceito** (criar, publicar, cancelar pela F04): status `2xx` ou `3xx`; o efeito aparece no banco.
  - **não encontrado** (R13): `mesma <resposta> <id pedido> <resposta para evt_aaaaaaaaaaaa> evt_aaaaaaaaaaaa`
    (mesma requisição, mesma persona, id inexistente) → `iguais status=4xx`.
  - **guard de participante**: status `4xx` e `has <base> 'Acesso restrito a organizadores'` ≥ 1 (AC-F02-06).
  - **guard de visitante**: status `3xx` e `locpath <base>` = `/entrar` (AC-F02-06).
  - **início de item:** a primeira chamada de todo item começa com `rm -f "$EV/_limites.txt"` (o item anterior já
    passou o arquivo adiante com `fim_item`).
  - **fim de item:** todo item termina com `fim_item <ID>` → `sem-limite <ID>`; `LIMITE-ESTOUROU` reprova o item.
- **Serviços:** Docker com Compose v2; `bg up npm run up` na raiz e `espera up 600` (repetir, cada vez numa chamada
  nova, enquanto retornar 2). Das linhas impressas: `grep -E '^(WEB|API|PROJECT|KEY)=' "$EV/_up.txt" | sed 's/^/export /' >> "$W/env.sh"`.
  Nunca supor porta; `$WEB` e `$API` são o mesmo endereço.
- **Estado:** contas e chave da seed; eventos criados pelo próprio item pelo fixture da F01
  (`fx_event --organizer <email> …`) ou pela interface da F04 (`criar` + `fpost …/publicar`), nunca reaproveitados
  de outro item. Ingressos sempre comprados pela API da F03 (`compra`), com os cartões do brief:
  `4000000000000001` (aprovado, 2–5 s), `4000000000000002` (recusado, 2–5 s), `4000000000000003` (aprovado,
  30–40 s). Estados `refunded`/`cancelled` em evento **não** cancelado só existem por montagem SQL declarada no
  `dado` de `UI-CHK-03` (R11 só os produz cancelando o evento; o que se verifica continua sendo a decisão do
  check-in). Código inexistente: `ZZZZZZZZ`, conferido no `dado` (`psql_q "select count(*) from tickets where code = 'ZZZZZZZZ'"` → `0`).
- **Configuração:** atrasos padrão do gateway (sem `GATEWAY_DELAY_SCALE` no ambiente do produto).
- **Limites de tempo:** todo comando tem limite real; passou = `REPROVADO`. `curl` sempre com `--max-time 10`
  (dentro das funções e do script de rajada); `psql_q` e `fx_event` 30 s (`lim`); `npm run up` 600 s e
  `npm run gates` 900 s, sempre por `bg` + `espera` (cada chamada de `espera` dura no máximo ~90 s e devolve
  `ainda rodando`, retorno 2, para ser chamada de novo). Chamadas com `ate 45` duram menos de 100 s. Esperas de
  produto: `marca` **imediatamente antes** da compra de referência; `wait_status` consulta a cada 1 s.
- **Ordem sugerida:** `UI-CHK-01` a `07`, `E2E-CHK-01` a `03` e, por último e sozinho, `GATE-F06-01`.
- **Ferramentas:** `curl`, `awk`, `grep`, `sed` (sem `-i`), `cmp`, `sort`, `uniq`, `seq`, `xargs`, `tr`, Node ≥ 22.
  `playwright-cli` opcional para screenshot da página de gestão com a mensagem (evidência adicional; o veredito vem
  do HTML, da API e do banco).

## Gates
- `npm run gates` — código 0, com a contagem de testes de cada suíte na saída e as suítes da F06 nomeadas (ver
  `GATE-F06-01`).

#### `GATE-F06-01` — gates verdes com as suítes da F06 (decisão pura, rota e serviço, check-in concorrente)
- dado: `rm -f "$EV/_limites.txt"`; `git diff --quiet HEAD -- src tests && echo sem-alteracoes` → `sem-alteracoes` e
  `git status --porcelain -- src tests` → vazio; nenhum outro item com limite de tempo em execução
- quando: `bg gates npm run gates` e `espera gates 900` (repetir, cada vez numa chamada nova, enquanto retornar 2)
- então:
  - `exit=0` e `dur` ≤ 900 s; a saída contém `<== gate unit: ok`, `<== gate integration: ok`,
    `<== gate concurrency: ok`; `grep -E 'Tests .*failed' "$EV/_gates.txt"` → nada
  - as três suítes da F06, com os nomes de arquivo fixados no `plan.md` e na `spec.md` (seção 7), cada uma com
    N ≥ 1 testes:
    - `grep -E '\|unit\| tests/unit/checkin\.test\.ts \([1-9][0-9]* tests?\)' "$EV/_gates.txt"` → ao menos 1 linha
    - `grep -E '\|integration\| tests/integration/checkin\.test\.ts \([1-9][0-9]* tests?\)' "$EV/_gates.txt"` → ao menos 1 linha
    - `grep -E '\|concurrency\| tests/concurrency/checkin-race\.test\.ts \([1-9][0-9]* tests?\)' "$EV/_gates.txt"` → ao menos 1 linha
  - depois, `lim 30 docker ps -a --filter label=com.docker.compose.project=$PROJECT-gates -q` → vazio
- evidência esperada: `_gates.txt` e a saída dos `grep` e do `docker ps` em `GATE-F06-01.txt`; por último `fim_item GATE-F06-01` → `sem-limite GATE-F06-01`
- regras: R10, R13

## Mapa de cobertura
| Critério (ID do PRD + texto) | Itens |
|---|---|
| AC-F06-01 Código inexistente ou de outro evento resulta em `Ingresso inválido para este evento` (R10). | `UI-CHK-04`, `UI-CHK-05`, `UI-CHK-06`, `E2E-CHK-02` |
| AC-F06-02 Em evento cancelado, código de ingresso do evento resulta em `Evento cancelado` (R10). | `UI-CHK-05`, `E2E-CHK-02` |
| AC-F06-03 Ingresso pendente, recusado, cancelado ou estornado em evento não cancelado resulta em `Ingresso não confirmado` (R10). | `UI-CHK-03`, `E2E-CHK-01`, `E2E-CHK-02` |
| AC-F06-04 Ingresso confirmado que já passou pelo check-in resulta em `Ingresso já utilizado` (R10). | `UI-CHK-02`, `E2E-CHK-01`, `E2E-CHK-02`, `E2E-CHK-03` |
| AC-F06-05 Ingresso confirmado sem check-in resulta em `Entrada liberada` e fica marcado; a ordem das verificações é a de R10 (R10). | `UI-CHK-01`, `UI-CHK-03`, `UI-CHK-04`, `UI-CHK-05`, `E2E-CHK-03`, `GATE-F06-01` |
| CX-10 Código de ingresso comprado pela API e confirmado resulta em `Entrada liberada` e `checkedIn: true` na consulta da API; código de ingresso ainda pendente (cartão lento) ou recusado resulta em `Ingresso não confirmado` (R10). | `E2E-CHK-01`, `UI-CHK-01` |
| Decisão de arquitetura (`docs/arquitetura.md` 4.5), não do brief: código com `trim` + maiúsculas no check-in | `UI-CHK-07` |
| CX-11 O check-in só opera na página de gestão do dono (B não consegue fazer check-in em evento de A); código de ingresso de outro evento resulta em `Ingresso inválido para este evento`; `Entrada liberada` aumenta Check-ins em 1 sem mudar Confirmados; depois do cancelamento pela página de gestão, o código resulta em `Evento cancelado` (R10, R12, R13). | `E2E-CHK-02`, `UI-CHK-06`, `UI-CHK-01` |

Passos do Fluxo do avaliador exercitados aqui (com compras pela API no lugar da vitrine): 10 (`E2E-CHK-02`,
passos 1 a 4 e 7), 11 (`E2E-CHK-02`, passos 5 e 6; `UI-CHK-06`) e 14 (`E2E-CHK-02`, passos 8 a 10).

## UI
**Modo de verificação:** `curl` com cookie jar por persona (`chk` envia o formulário de check-in da página de
gestão como o navegador; `cpost` faz o POST direto), conferindo a mensagem no texto visível (`msgs`), o painel
(`painel`, `pv`), a API de parceiros (`tkt`) e o banco (`ksnap`, `chkd`, `psql_q`).

#### `UI-CHK-01` — ingresso confirmado sem check-in: `Entrada liberada`, marcado no banco e na API
- dado: `rm -f "$EV/_limites.txt"`; `salva_evt E1 "$(fx_event --organizer org.a@catraca.test --capacity 3 --price-cents 1000 --status published --name "CHK1 $S")"`;
  `marca`; `compra K1 CK1 "$E1" k1@example.com 4000000000000001`; `compra K2 CK2 "$E1" k2@example.com 4000000000000001`;
  `wait_status "$K1" confirmed 10` e `wait_status "$K2" confirmed 10` → sem `ESTOUROU`;
  `gest orga UI-CHK-01-p "$E1"` → `200`, com `tem UI-CHK-01-p "$(attr action /organizador/eventos/$E1/checkin)"` ≥ 1
  e `tem UI-CHK-01-p "$(attr name code)"` ≥ 1; **página sem mensagem** (`msgs UI-CHK-01-p` → `NENHUMA`);
  `painel UI-CHK-01-p` → `Confirmados=2|Pendentes=0|Check-ins=0|Vagas disponíveis=1|Receita=R$ 20,00|Estornados=0`;
  `chkd "$K1"` → `f`
- quando: `chk orga UI-CHK-01-a "$E1" "$CK1"`
- então:
  - **check-in → `Entrada liberada`**
  - `chkd "$K1"` → `t`; `chkd "$K2"` → `f`; `tkt "$K1" | jget checkedIn` → `true` e `tkt "$K1" | jget status` →
    `confirmed`; `tkt "$K2" | jget checkedIn` → `false`
  - `gest orga UI-CHK-01-g "$E1"`: `painel UI-CHK-01-g` →
    `Confirmados=2|Pendentes=0|Check-ins=1|Vagas disponíveis=1|Receita=R$ 20,00|Estornados=0`; **página sem
    mensagem** (recarregar não repete a mensagem)
  - o segundo ingresso também entra, com o código exato: `chk orga UI-CHK-01-b "$E1" "$CK2"` → **check-in →
    `Entrada liberada`**; `chkd "$K2"` → `t`; `gest orga UI-CHK-01-h "$E1"`; `pv UI-CHK-01-h Check-ins` → `2`;
    `pv UI-CHK-01-h Confirmados` → `2`
- evidência esperada: `.h`/`.html`/`.corpo` das requisições, saídas de `chk`, `chkd`, `tkt` e `painel` em `UI-CHK-01.txt` (screenshot opcional); por último `fim_item UI-CHK-01` → `sem-limite UI-CHK-01`
- regras: R10 (item 5), R12

#### `UI-CHK-02` — código repetido: `Ingresso já utilizado`, sem regravar o check-in
- dado: `rm -f "$EV/_limites.txt"`; `salva_evt E2 "$(fx_event --organizer org.a@catraca.test --capacity 2 --price-cents 1000 --status published --name "CHK2 $S")"`;
  `marca`; `compra R1 CR1 "$E2" r1@example.com 4000000000000001`; `wait_status "$R1" confirmed 10`;
  `chk orga UI-CHK-02-a "$E2" "$CR1"` → **check-in → `Entrada liberada`**; `chkd "$R1"` → `t`;
  `grava r1.ci ci "$R1"` → `gravado r1.ci`
- quando: `chk orga UI-CHK-02-b "$E2" "$CR1"`
- então:
  - **check-in → `Ingresso já utilizado`**
  - `igual r1.ci ci "$R1"` → `igual` (check-in não regravado)
  - terceira tentativa, depois de recarregar: `chk orga UI-CHK-02-c "$E2" "$CR1"` → **check-in → `Ingresso já
    utilizado`**; `igual r1.ci ci "$R1"` → `igual`
  - `tkt "$R1" | jget checkedIn` → `true`; `gest orga UI-CHK-02-g "$E2"`; `painel UI-CHK-02-g` →
    `Confirmados=1|Pendentes=0|Check-ins=1|Vagas disponíveis=1|Receita=R$ 10,00|Estornados=0`
- evidência esperada: saídas de `chk`, `cmp`, `tkt` e `painel` em `UI-CHK-02.txt`; por último `fim_item UI-CHK-02` → `sem-limite UI-CHK-02`
- regras: R10 (item 4), R12

#### `UI-CHK-03` — pendente, recusado, estornado e cancelado em evento publicado: `Ingresso não confirmado`, nada marcado
- dado (uma chamada): `rm -f "$EV/_limites.txt"`;
  `salva_evt E3 "$(fx_event --organizer org.a@catraca.test --capacity 6 --price-cents 1000 --status published --name "CHK3 $S")"`;
  `marca`; `compra P1 CP1 "$E3" p1@example.com 4000000000000003` (pendente até ≥ 30 s);
  `compra P2 CP2 "$E3" p2@example.com 4000000000000002`; `compra P3 CP3 "$E3" p3@example.com 4000000000000001`;
  `compra P4 CP4 "$E3" p4@example.com 4000000000000001`; `compra P5 CP5 "$E3" p5@example.com 4000000000000001`;
  `wait_status "$P2" declined 10`; `wait_status "$P3" confirmed 10`, o mesmo para `P4` e `P5` → sem `ESTOUROU`;
  `chk orga UI-CHK-03-p5 "$E3" "$CP5"` → **check-in → `Entrada liberada`**;
  montagem SQL (estados que só o cancelamento produz, aqui com o evento ainda publicado, para isolar o item 3 de R10):
  `psql_q "update tickets set status = 'refunded', updated_at = now() where id in ('$P3','$P5'); update tickets set status = 'cancelled', updated_at = now() where id = '$P4'; update events set occupied = occupied - 3 where id = '$E3'"`;
  conferência: `psql_q "select status||'|'||occupied from events where id = '$E3'"` → `published|1`;
  `psql_q "select string_agg(status, ',' order by array_position(array['$P1','$P2','$P3','$P4','$P5'], id)) from tickets where event_id = '$E3'"`
  → `pending,declined,refunded,cancelled,refunded`; `chkd "$P5"` → `t`; `grava k3 ksnap "$E3"` → `gravado k3`
- quando (mesma chamada): `chk orga UI-CHK-03-<k> "$E3" "$CP<k>"` para `k` = 1, 2, 3, 4, 5, nessa ordem; logo
  depois de `UI-CHK-03-1`, `tkt_status "$P1"` e `el`
- então:
  - as cinco: **check-in → `Ingresso não confirmado`** (inclusive `P5`, que já tinha check-in: o item 3 de R10 vem
    antes do 4)
  - depois de `UI-CHK-03-1`: `tkt_status "$P1"` → `pending` e `el` < 29 (se ≥ 29, a execução é inválida: refazer o
    item com nomes novos, sem contar como falha)
  - **nada marcado**: `igual k3 ksnap "$E3"` → `igual`; `tkt "$P3" | jget checkedIn` → `false`
  - `gest orga UI-CHK-03-g "$E3"`; `pv UI-CHK-03-g Check-ins` → `0`
- evidência esperada: saídas em ordem (com `el`) de `compra`, `wait_status`, consultas, `chk`, `cmp` e `pv` em `UI-CHK-03.txt`; por último `fim_item UI-CHK-03` → `sem-limite UI-CHK-03`
- regras: R10 (item 3 antes do 4), R05

#### `UI-CHK-04` — código inexistente, de outro evento (de A e de B) ou malformado: `Ingresso inválido para este evento`
- dado (uma chamada): `rm -f "$EV/_limites.txt"`;
  `salva_evt X "$(fx_event --organizer org.a@catraca.test --capacity 2 --price-cents 1000 --status published --name "CHK4x $S")"`;
  `salva_evt Y "$(fx_event --organizer org.a@catraca.test --capacity 2 --price-cents 1000 --status published --name "CHK4y $S")"`;
  `salva_evt Z "$(fx_event --organizer org.b@catraca.test --capacity 2 --price-cents 1000 --status published --name "CHK4z $S")"`;
  `marca`; `compra X1 CX1 "$X" x1@example.com 4000000000000001`; `compra Y1 CY1 "$Y" y1@example.com 4000000000000001`;
  `compra Z1 CZ1 "$Z" z1@example.com 4000000000000001`; `wait_status` dos três `confirmed 10` → sem `ESTOUROU`;
  `psql_q "select count(*) from tickets where code = 'ZZZZZZZZ'"` → `0`;
  `salva LONGO "$(node -e 'process.stdout.write("A".repeat(300))')"`; `grava k4 ksnap "$X" "$Y" "$Z"` → `gravado k4`
- quando: no evento `X`, cada um isolado, `chk orga UI-CHK-04-<k> "$X" "<código>"` com:
  `a` `ZZZZZZZZ`; `b` `"$CY1"` (outro evento de A); `c` `"$CZ1"` (evento de B); `d` `""` (vazio); `e` `"   "`;
  `f` `"' OR '1'='1"`; `g` `"$LONGO"` (300 caracteres); `h` `"-$CX1"` (começa com `-`); `i` `"$X1"` (id do ingresso
  no lugar do código)
- então:
  - as nove: **check-in → `Ingresso inválido para este evento`** (nenhum `resp=RUIM`, ou seja, nenhum `5xx`)
  - **nada marcado**: `igual k4 ksnap "$X" "$Y" "$Z"` → `igual`
  - controles (os códigos eram válidos nos próprios eventos): `chk orga UI-CHK-04-y "$Y" "$CY1"`,
    `chk orgb UI-CHK-04-z "$Z" "$CZ1"` e `chk orga UI-CHK-04-x "$X" "$CX1"` → **check-in → `Entrada liberada`**
    cada; depois `chkd "$X1"`, `chkd "$Y1"`, `chkd "$Z1"` → `t`, `t`, `t`
- evidência esperada: saídas de `chk` (com `.corpo` de cada envio), `cmp` e `chkd` em `UI-CHK-04.txt`; por último `fim_item UI-CHK-04` → `sem-limite UI-CHK-04`
- regras: R10 (item 1), R13

#### `UI-CHK-05` — evento cancelado: `Evento cancelado` para todo ingresso do evento, `inválido` para os outros
- dado (uma chamada): `rm -f "$EV/_limites.txt"`;
  `salva_evt V "$(fx_event --organizer org.a@catraca.test --capacity 5 --price-cents 1000 --status published --name "CHK5 $S")"`;
  `salva_evt VW "$(fx_event --organizer org.a@catraca.test --capacity 2 --price-cents 1000 --status published --name "CHK5w $S")"`;
  `marca`; `salva T_V5 "$T_REF"`; `compra V1 CV1 "$V" v1@example.com 4000000000000001`; `compra V2 CV2 "$V" v2@example.com 4000000000000001`;
  `compra V3 CV3 "$V" v3@example.com 4000000000000002`; `compra V4 CV4 "$V" v4@example.com 4000000000000003`;
  `compra W1 CW1 "$VW" w1@example.com 4000000000000001`; `wait_status` de `V1`, `V2`, `W1` `confirmed 10` e de `V3`
  `declined 10` → sem `ESTOUROU`; `chk orga UI-CHK-05-v1 "$V" "$CV1"` → **check-in → `Entrada liberada`**;
  `el` < 29 (senão execução inválida: refazer com nomes novos); cancelamento pela página de gestão:
  `gest orga UI-CHK-05-g "$V"`; `marca`; `fpost orga UI-CHK-05-x UI-CHK-05-g "/organizador/eventos/$V/cancelar"` →
  **aceito**; logo depois, `echo "desde-compra=$(( $(date +%s) - T_V5 ))s"` → menos de 29 s (senão execução inválida:
  refazer o item com nomes novos, sem contar como falha; garante que `V4` ainda estava pendente no cancelamento); `wait_status "$V4" cancelled 10`, `wait_status "$V1" refunded 10`, `wait_status "$V2" refunded 10` →
  sem `ESTOUROU`; `psql_q "select status from events where id = '$V'"` → `cancelled`; `tkt_status "$V3"` →
  `declined`; `psql_q "select count(*) from tickets where code = 'ZZZZZZZZ'"` → `0`; `grava k5 ksnap "$V" "$VW"` → `gravado k5`
- quando: cada um isolado, por POST direto (não depende do campo na página),
  `chkp orga UI-CHK-05-c<k> "$V" "<código>"` com: `a` `"$CV1"` (estornado, com check-in); `b` `"$CV2"` (estornado);
  `c` `"$CV3"` (recusado); `d` `"$CV4"` (cancelado, era pendente); `e` `"$CV2"` de novo (código exato);
  `f` `ZZZZZZZZ`; `g` `"$CW1"` (outro evento de A); `h` `""`
- então:
  - `ca` a `ce`: **check-in direto → `Evento cancelado`** (item 2 de R10 antes do 3 e do 4)
  - `cf` a `ch`: **check-in direto → `Ingresso inválido para este evento`** (item 1 antes do 2)
  - **nada marcado**: `igual k5 ksnap "$V" "$VW"` → `igual`
  - `gest orga UI-CHK-05-p "$V"`; `painel UI-CHK-05-p` →
    `Confirmados=0|Pendentes=0|Check-ins=0|Vagas disponíveis=0|Receita=R$ 0,00|Estornados=2`
  - controle: `chk orga UI-CHK-05-w "$VW" "$CW1"` → **check-in → `Entrada liberada`**
  - **campo em evento cancelado** (decisão de arquitetura, não do brief; avaliado à parte, não condiciona os bullets
    acima): `gest orga UI-CHK-05-0 "$V"` → `200`; formulário de check-in e campo `code` presentes; **página sem
    mensagem**
- evidência esperada: saídas em ordem (com `el`, `desde-compra` e `t=`) de `compra`, `wait_status`, `fpost`, `chk`, `chkp`, `igual` e `painel` em `UI-CHK-05.txt` (screenshot opcional da página cancelada com a mensagem); por último `fim_item UI-CHK-05` → `sem-limite UI-CHK-05`
- regras: R10 (itens 1 e 2), R11, R12

#### `UI-CHK-06` — B, participante e visitante não fazem check-in no evento de A, nem por POST direto
- dado: `rm -f "$EV/_limites.txt"`; `salva_evt G "$(fx_event --organizer org.a@catraca.test --capacity 3 --price-cents 4321 --status published --name "CHK6 $S" --venue "Sala Secreta $S")"`;
  `salva_evt H "$(fx_event --organizer org.b@catraca.test --capacity 2 --price-cents 1000 --status published --name "CHK6b $S")"`;
  `marca`; `compra G1 CG1 "$G" g1@example.com 4000000000000001`; `wait_status "$G1" confirmed 10`;
  `grava k6 ksnap "$G"` → `gravado k6`; `gest orga UI-CHK-06-a0 "$G"`; `painel UI-CHK-06-a0` →
  `Confirmados=1|Pendentes=0|Check-ins=0|Vagas disponíveis=2|Receita=R$ 43,21|Estornados=0`
- quando: `cpost orgb UI-CHK-06-b "$G" "$CG1"`; `cpost orgb UI-CHK-06-b0 evt_aaaaaaaaaaaa "$CG1"`;
  `cpost par UI-CHK-06-p "$G" "$CG1"`; `rm -f "$TMPD/vis.jar"; cpost vis UI-CHK-06-v "$G" "$CG1"`;
  `gest orgb UI-CHK-06-bg "$G"`
- então:
  - B: **não encontrado** (`mesma UI-CHK-06-b "$G" UI-CHK-06-b0 evt_aaaaaaaaaaaa` → `iguais status=4xx`);
    participante: **guard de participante**; visitante: **guard de visitante**
  - nenhum dado nem mensagem nas três respostas e na página vista por B:
    `semdados <base> "CHK6 $S" "Sala Secreta $S" "43,21" "$CG1" "Entrada liberada" "Ingresso já utilizado" "Ingresso não confirmado" "Evento cancelado" "Ingresso inválido para este evento"`
    → todos `0` para `UI-CHK-06-b`, `UI-CHK-06-p`, `UI-CHK-06-v` e `UI-CHK-06-bg`; `tem UI-CHK-06-bg "$(attr name code)"` → `0`
  - **nada marcado**: `igual k6 ksnap "$G"` → `igual`; `tkt "$G1" | jget checkedIn` → `false`
  - B no próprio evento com o código de A: `chk orgb UI-CHK-06-h "$H" "$CG1"` → **check-in → `Ingresso inválido para
    este evento`**; `igual k6 ksnap "$G"` → `igual`
  - o dono consegue: `chk orga UI-CHK-06-a "$G" "$CG1"` → **check-in → `Entrada liberada`**; `chkd "$G1"` → `t`
- evidência esperada: `.h`/`.html` das cinco requisições, saídas de `mesma`, `semdados`, `cmp`, `chk` e `tkt` em `UI-CHK-06.txt`; por último `fim_item UI-CHK-06` → `sem-limite UI-CHK-06`
- regras: R13, R10

#### `UI-CHK-07` — código digitado com espaços e minúsculas é normalizado (decisão de arquitetura, não do brief)
- escopo: `docs/arquitetura.md` 4.5 e `spec.md` seção 3 ("Normalização": `trim` + maiúsculas). O brief não fixa; este
  item não comprova nenhum critério de R10 e não condiciona os itens `UI-CHK-01` a `06`
- dado: `rm -f "$EV/_limites.txt"`;
  `salva_evt EN "$(fx_event --organizer org.a@catraca.test --capacity 2 --price-cents 1000 --status published --name "CHK7 $S")"`;
  `marca`; `compra N1 CN1 "$EN" n1@example.com 4000000000000001`; `wait_status "$N1" confirmed 10` → sem `ESTOUROU`;
  `salva CN1L "$(printf '%s' "$CN1" | tr 'A-Z' 'a-z')"`; `chkd "$N1"` → `f`
- quando: `chk orga UI-CHK-07-a "$EN" "  $CN1L  "`
- então:
  - **check-in → `Entrada liberada`**; `chkd "$N1"` → `t`; `tkt "$N1" | jget checkedIn` → `true`
  - de novo, normalizado: `chk orga UI-CHK-07-b "$EN" " $CN1L"` → **check-in → `Ingresso já utilizado`**
- evidência esperada: saídas de `compra`, `chk`, `chkd` e `tkt` em `UI-CHK-07.txt`; por último `fim_item UI-CHK-07` → `sem-limite UI-CHK-07`
- regras: nenhuma do brief (arquitetura 4.5)

## E2E
**Modo de verificação:** cenário com API de parceiros (compras e consulta), página de gestão (check-in, painel,
cancelamento) e banco, na ordem descrita, com esperas medidas a partir de `T_REF`.

#### `E2E-CHK-01` — ingressos da API: confirmado liberado com `checkedIn: true`; pendente (lento) e recusado não confirmados (CX-10)
- dado: `rm -f "$EV/_limites.txt"`; `salva_evt K10 "$(fx_event --organizer org.a@catraca.test --capacity 5 --price-cents 3000 --status published --name "CK10 $S")"`
- quando:
  1. (uma chamada) `marca; salva T_K10 "$T_REF"`; `compra A1 CA1 "$K10" a1@example.com 4000000000000001`;
     `compra A3 CA3 "$K10" a3@example.com 4000000000000003`; `compra A2 CA2 "$K10" a2@example.com 4000000000000002`;
     `wait_status "$A1" confirmed 10`; `wait_status "$A2" declined 10`;
     `chk orga E2E-CHK-01-a "$K10" "$CA1"`; `chk orga E2E-CHK-01-b "$K10" "$CA3"`; `tkt "$A3" > "$TMPD/a3.json"`; `el`;
     `chk orga E2E-CHK-01-c "$K10" "$CA2"`
  2. (outra chamada) `salva T_REF "$T_K10"`; `ate 45`; `tkt_status "$A3"`; `chk orga E2E-CHK-01-d "$K10" "$CA3"`;
     `chk orga E2E-CHK-01-e "$K10" "$CA1"`; `gest orga E2E-CHK-01-g "$K10"`
- então:
  - passo 1: nenhum `ESTOUROU`; `a` **check-in → `Entrada liberada`**; `tkt "$A1"` com `jget checkedIn` → `true`,
    `jget status` → `confirmed`, `jget code` → `$CA1`, `jget eventId` → `$K10`
  - passo 1: `b` **check-in → `Ingresso não confirmado`**; `jget status < "$TMPD/a3.json"` → `pending`,
    `jget checkedIn < "$TMPD/a3.json"` → `false`; `el` impresso < 29 (senão execução inválida: refazer com nomes novos)
  - passo 1: `c` **check-in → `Ingresso não confirmado`**; `tkt "$A2"` com `jget status` → `declined` e
    `jget checkedIn` → `false`; `chkd "$A2"` → `f`, `chkd "$A3"` → `f`
  - passo 2: `tkt_status "$A3"` → `confirmed`; `d` **check-in → `Entrada liberada`**; `tkt "$A3" | jget checkedIn`
    → `true`; `e` **check-in → `Ingresso já utilizado`**; `painel E2E-CHK-01-g` →
    `Confirmados=2|Pendentes=0|Check-ins=2|Vagas disponíveis=3|Receita=R$ 60,00|Estornados=0`
- evidência esperada: saídas em ordem (com `t=` e `el`) de `compra`, `wait_status`, `chk`, `tkt` e `painel` em `E2E-CHK-01.txt`; por último `fim_item E2E-CHK-01` → `sem-limite E2E-CHK-01`
- regras: R10, R08, R12

#### `E2E-CHK-02` — check-in no evento do organizador: quatro mensagens, Check-ins +1, outro evento, B barrado, cancelamento (CX-11; passos 10, 11, 14)
- dado (uma chamada): `rm -f "$EV/_limites.txt"`; sessões `orga` e `orgb`;
  `criar orga E2E-CHK-02-c "CK11 $S" "$D30" "Galpão CK11 $S" 4 '150,00'` → **aceito**; `salva_evt K11 "$(evid "CK11 $S")"`;
  `gest orga E2E-CHK-02-g "$K11"`; `fpost orga E2E-CHK-02-pub E2E-CHK-02-g "/organizador/eventos/$K11/publicar"` →
  **aceito** (`psql_q "select status from events where id = '$K11'"` → `published`);
  `salva_evt K2B "$(fx_event --organizer org.b@catraca.test --capacity 2 --price-cents 2000 --status published --name "CK11b $S")"`;
  `marca`; `compra C1 CC1 "$K11" c1@example.com 4000000000000001`; `compra C2 CC2 "$K11" c2@example.com 4000000000000001`;
  `compra D1 CD1 "$K11" d1@example.com 4000000000000002`; `compra C3 CC3 "$K2B" c3@example.com 4000000000000001`;
  `wait_status` de `C1`, `C2`, `C3` `confirmed 10` e de `D1` `declined 10` → sem `ESTOUROU`;
  `psql_q "select count(*) from tickets where code = 'ZZZZZZZZ'"` → `0`; `grava k11b ksnap "$K2B"` → `gravado k11b`;
  `gest orga E2E-CHK-02-0 "$K11"`; `painel E2E-CHK-02-0` →
  `Confirmados=2|Pendentes=0|Check-ins=0|Vagas disponíveis=2|Receita=R$ 300,00|Estornados=0`
- quando:
  1. `chk orga E2E-CHK-02-1 "$K11" "$CC1"`
  2. `chk orga E2E-CHK-02-2 "$K11" "$CC1"`
  3. `chk orga E2E-CHK-02-3 "$K11" "$CD1"`
  4. `chk orga E2E-CHK-02-4 "$K11" ZZZZZZZZ`
  5. `chk orga E2E-CHK-02-5 "$K11" "$CC3"` (código do evento de B, como o C3 do passo 11)
  6. `cpost orgb E2E-CHK-02-6 "$K11" "$CC2"` e `cpost orgb E2E-CHK-02-6z evt_aaaaaaaaaaaa "$CC2"`
  7. `gest orga E2E-CHK-02-7 "$K11"`
  8. (uma chamada) página aberta antes da compra lenta: `gest orga E2E-CHK-02-aberta "$K11"`; `marca`;
     `compra T5 CT5 "$K11" t5@example.com 4000000000000003`; `fpost orga E2E-CHK-02-8 E2E-CHK-02-aberta "/organizador/eventos/$K11/cancelar"`;
     `wait_status "$T5" cancelled 10`, `wait_status "$C1" refunded 10`, `wait_status "$C2" refunded 10`
  9. cada um isolado, por POST direto: `chkp orga E2E-CHK-02-9<k> "$K11" "<código>"` com `a` `"$CC1"`, `b` `"$CC2"`, `c` `"$CT5"`,
     `d` `"$CD1"`, `e` `"$CC3"`, `f` `ZZZZZZZZ`
  10. `gest orga E2E-CHK-02-10 "$K11"`
  11. `chk orgb E2E-CHK-02-11 "$K2B" "$CC3"`
- então:
  - passo 1: **check-in → `Entrada liberada`**; passo 2: **→ `Ingresso já utilizado`**; passo 3: **→ `Ingresso não
    confirmado`**; passo 4: **→ `Ingresso inválido para este evento`**
  - passo 5: **check-in → `Ingresso inválido para este evento`**; `igual k11b ksnap "$K2B"` → `igual` (o ingresso de B não
    foi marcado)
  - passo 6: **não encontrado** (`mesma E2E-CHK-02-6 "$K11" E2E-CHK-02-6z evt_aaaaaaaaaaaa` → `iguais status=4xx`);
    `semdados E2E-CHK-02-6 "CK11 $S" "Galpão CK11 $S" "$CC2" "300,00" "Entrada liberada"` → todos `0`;
    `chkd "$C2"` → `f`
  - passo 7: `painel E2E-CHK-02-7` → `Confirmados=2|Pendentes=0|Check-ins=1|Vagas disponíveis=2|Receita=R$ 300,00|Estornados=0`
    (Check-ins 0 → 1, Confirmados 2 → 2)
  - passo 8: `compra` → `202`; cancelamento **aceito**; nenhum `ESTOUROU`; `psql_q "select status from events where id = '$K11'"` → `cancelled`
  - passo 9: `a`, `b`, `c`, `d` → **check-in direto → `Evento cancelado`**; `e`, `f` → **check-in direto → `Ingresso
    inválido para este evento`**; `chkd "$C2"` → `f` e `chkd "$T5"` → `f` (nada marcado depois do cancelamento)
  - passo 10: `painel E2E-CHK-02-10` → `Confirmados=0|Pendentes=0|Check-ins=0|Vagas disponíveis=0|Receita=R$ 0,00|Estornados=2`
  - passo 10, à parte: **campo em evento cancelado** em `E2E-CHK-02-10` (decisão de arquitetura, não do brief; não
    condiciona os demais bullets)
  - passo 11: **check-in → `Entrada liberada`** (B opera o próprio evento); `chkd "$C3"` → `t`
- evidência esperada: saídas em ordem (com `t=`) de `criar`, `fpost`, `compra`, `wait_status`, `chk`, `cpost`, `mesma`, `semdados`, `cmp` e `painel` em `E2E-CHK-02.txt` (screenshot opcional da página cancelada com `Evento cancelado`); por último `fim_item E2E-CHK-02` → `sem-limite E2E-CHK-02`
- regras: R10, R11, R12, R13

#### `E2E-CHK-03` — check-ins simultâneos do mesmo código: exatamente um `Entrada liberada`
- dado (primeira chamada): `rm -f "$EV/_limites.txt"`; script da rajada gravado em arquivo, sem recuo (10 POSTs
  simultâneos com a sessão de A, jar só de leitura):

```sh
cat > "$TMPD/chk-burst.sh" <<'EOF'
rm -f "$EV"/E2E-CHK-03-"$RODADA"-*.html
seq 10 | xargs -P 10 -I{} curl -s --max-time 10 -L -b "$TMPD/orga.jar" \
  -o "$EV/E2E-CHK-03-$RODADA-{}.html" -w "%{http_code}\n" \
  --data-urlencode "code=$CODIGO" "$WEB/organizador/eventos/$EVENTO/checkin" | sort | uniq -c
EOF
```

- quando: três rodadas `r` = 1, 2, 3; **uma chamada de Bash por rodada, incluindo o dado dela**, nesta ordem:
  `salva_evt Q<r> "$(fx_event --organizer org.a@catraca.test --capacity 2 --price-cents 1000 --status published --name "CHK-R<r> $S")"`;
  `marca`; `compra U<r> CU<r> "$Q<r>" u<r>@example.com 4000000000000001`; `wait_status "$U<r>" confirmed 10` → sem
  `ESTOUROU`; `salva RODADA <r>`; `salva_evt EVENTO "$Q<r>"`; `salva CODIGO "$CU<r>"`; `bg chkr<r> sh "$TMPD/chk-burst.sh"`;
  `espera chkr<r> 60`
- então, para cada rodada:
  - `espera` → `exit=0` dentro de 60 s; em `grep -v '^exit=' "$EV/_chkr<r>.txt" | awk '{print $1, $2}'` a soma das
    contagens é `10` e todo código é `2xx` ou `4xx` diferente de `401`, `403` e `404`
  - `for i in $(seq 10); do msgs "E2E-CHK-03-<r>-$i"; done | sort | uniq -c | awk '{$1=$1; print}'` → exatamente
    duas linhas: `1 Entrada liberada` e `9 Ingresso já utilizado`
  - `chkd "$U<r>"` → `t`; `gest orga E2E-CHK-03-g<r> "$Q<r>"`; `painel E2E-CHK-03-g<r>` →
    `Confirmados=1|Pendentes=0|Check-ins=1|Vagas disponíveis=1|Receita=R$ 10,00|Estornados=0`
- evidência esperada: `_chkr1.txt` a `_chkr3.txt`, os 30 `.html`, a contagem de mensagens e o `painel` de cada rodada em `E2E-CHK-03.txt`; por último `fim_item E2E-CHK-03` → `sem-limite E2E-CHK-03`
- regras: R10 (item 4 e 5, marcação atômica), R12
