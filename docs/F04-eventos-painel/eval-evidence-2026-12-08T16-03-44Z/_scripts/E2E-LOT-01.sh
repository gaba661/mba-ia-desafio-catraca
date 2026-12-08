. /tmp/tmp.z8PEzqM5tX/env.sh && cd "$RAIZ"
set -v
criar orga E2E-LOT-01-c "LOT1 $S" "$D30" "Auditório $S" 4 '30,00'
salva L1 "$(evid "LOT1 $S")"; echo "L1=$L1"
gest orga E2E-LOT-01-g "$L1"
fpost orga E2E-LOT-01-p E2E-LOT-01-g "/organizador/eventos/$L1/publicar"
psql_q "select status from events where id = '$L1'"
marca; salva T_L1 "$T_REF"
buy "$L1" l1a@example.com 4000000000000003; salva LA "$(jget ticketId < "$TMPD/r.json")"
buy "$L1" l1b@example.com 4000000000000004; salva LB "$(jget ticketId < "$TMPD/r.json")"
buy "$L1" l1c@example.com 4000000000000001; salva LC "$(jget ticketId < "$TMPD/r.json")"
wait_status "$LC" confirmed 10
seats "$L1"
gest orga E2E-LOT-01-0 "$L1"
snap "$L1" > "$TMPD/l1.snap"; cat "$TMPD/l1.snap"
echo "el=$(el)"
fpost orga E2E-LOT-01-a E2E-LOT-01-0 "/organizador/eventos/$L1/editar" capacity=2
novas E2E-LOT-01-a E2E-LOT-01-0
volta E2E-LOT-01-a capacity 2
snap "$L1" | cmp -s - "$TMPD/l1.snap" && echo igual
seats "$L1"
echo "el=$(el) LA=$(tkt_status "$LA") LB=$(tkt_status "$LB")"
fpost orga E2E-LOT-01-b E2E-LOT-01-0 "/organizador/eventos/$L1/editar" capacity=3
seguir orga E2E-LOT-01-b E2E-LOT-01-b2
seats "$L1"
buy "$L1" l1x@example.com 4000000000000001
salva T_REF "$T_L1"; ate 45; echo "el=$(el)"
echo "LA=$(tkt_status "$LA") LB=$(tkt_status "$LB")"
seats "$L1"
gest orga E2E-LOT-01-d "$L1"
painel E2E-LOT-01-d
fpost orga E2E-LOT-01-e E2E-LOT-01-d "/organizador/eventos/$L1/editar" capacity=1
novas E2E-LOT-01-e E2E-LOT-01-d
volta E2E-LOT-01-e capacity 1
psql_q "select capacity, occupied from events where id = '$L1'"
fim_item E2E-LOT-01
