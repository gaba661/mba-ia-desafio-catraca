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
