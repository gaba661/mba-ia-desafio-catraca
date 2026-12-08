. /tmp/tmp.z8PEzqM5tX/env.sh && cd "$RAIZ"
set -v
criar orga E2E-PAINEL-01-c "PN1 $S" "$D30" "Arena $S" 5 '25,50'
salva N1 "$(evid "PN1 $S")"; echo "N1=$N1"
gest orga E2E-PAINEL-01-g "$N1"
fpost orga E2E-PAINEL-01-p E2E-PAINEL-01-g "/organizador/eventos/$N1/publicar"
psql_q "select status from events where id = '$N1'"
marca; salva T_N1 "$T_REF"
buy "$N1" n1a@example.com 4000000000000003; salva NA "$(jget ticketId < "$TMPD/r.json")"
buy "$N1" n1b@example.com 4000000000000001; salva NB "$(jget ticketId < "$TMPD/r.json")"
buy "$N1" n1c@example.com 4000000000000001; salva NC "$(jget ticketId < "$TMPD/r.json")"
buy "$N1" n1d@example.com 4000000000000002; salva ND "$(jget ticketId < "$TMPD/r.json")"
wait_status "$NB" confirmed 10
wait_status "$NC" confirmed 10
wait_status "$ND" declined 10
echo "el=$(el)"; gest orga E2E-PAINEL-01-a "$N1"
painel E2E-PAINEL-01-a
psql_q "select count(*) filter (where status='confirmed')||'|'||count(*) filter (where status='pending')||'|'||count(*) filter (where status='declined') from tickets where event_id = '$N1'"
seats "$N1"
psql_q "update tickets set checked_in_at = now() where id = '$NB'"
gest orga E2E-PAINEL-01-b "$N1"
painel E2E-PAINEL-01-b
salva T_REF "$T_N1"; ate 45; echo "el=$(el)"
tkt_status "$NA"
gest orga E2E-PAINEL-01-c2 "$N1"
painel E2E-PAINEL-01-c2
fim_item E2E-PAINEL-01
