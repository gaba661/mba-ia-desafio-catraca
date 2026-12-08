. /tmp/tmp.z8PEzqM5tX/env.sh && cd "$RAIZ"
set -v
criar orga E2E-CANC-01-c "E3 $S" "$D30" "Teatro E3 $S" 5 '50,00'
salva E3 "$(evid "E3 $S")"; echo "E3=$E3"
gest orga E2E-CANC-01-g "$E3"
fpost orga E2E-CANC-01-p E2E-CANC-01-g "/organizador/eventos/$E3/publicar"
psql_q "select status from events where id = '$E3'"
gest orga E2E-CANC-01-aberta "$E3"
tem E2E-CANC-01-aberta "$(attr action /organizador/eventos/$E3/cancelar)"
salva T_T5 "$(date +%s)"
buy "$E3" t5@example.com 4000000000000003; salva T5 "$(jget ticketId < "$TMPD/r.json")"
buy "$E3" t6@example.com 4000000000000001; salva T6 "$(jget ticketId < "$TMPD/r.json")"
salva T_REF "$T_T5"; wait_status "$T6" confirmed 20; echo "el=$(el)"
salva T_CANC "$(date +%s)"; fpost orga E2E-CANC-01-x E2E-CANC-01-aberta "/organizador/eventos/$E3/cancelar"
cat "$EV/E2E-CANC-01-x.corpo"; echo
seguir orga E2E-CANC-01-x E2E-CANC-01-x2
salva T_REF "$T_CANC"
wait_status "$T6" refunded 10
wait_status "$T5" cancelled 10
seats "$E3"
buy "$E3" t7@example.com 4000000000000001
psql_q "select status, occupied from events where id = '$E3'"
gest orga E2E-CANC-01-d "$E3"
echo "editar=$(tem E2E-CANC-01-d "$(attr action /organizador/eventos/$E3/editar)") publicar=$(tem E2E-CANC-01-d "$(attr action /organizador/eventos/$E3/publicar)") capacity=$(tem E2E-CANC-01-d "$(attr name capacity)")"
painel E2E-CANC-01-d
snap "$E3" > "$TMPD/e3.snap"; tsnap "$E3" > "$TMPD/e3.tsnap"; cat "$TMPD/e3.snap" "$TMPD/e3.tsnap"
editar orga E2E-CANC-01-e "$E3" "E3 volta $S" "$D30" "Teatro E3 $S" 10 '50,00'
req orga E2E-CANC-01-r -X POST "$WEB/organizador/eventos/$E3/publicar"
snap "$E3" | cmp -s - "$TMPD/e3.snap" && echo snap-igual
tsnap "$E3" | cmp -s - "$TMPD/e3.tsnap" && echo tsnap-igual
salva T_REF "$T_T5"; ate 45; echo "el=$(el)"
tkt_status "$T5"
tkt_status "$T6"
psql_q "select applied from gateway_requests where ticket_id = '$T5'"
gest orga E2E-CANC-01-f "$E3"
painel E2E-CANC-01-f
seats "$E3"
fim_item E2E-CANC-01
