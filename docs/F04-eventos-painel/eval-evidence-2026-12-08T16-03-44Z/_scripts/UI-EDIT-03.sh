. /tmp/tmp.z8PEzqM5tX/env.sh && cd "$RAIZ"
set -v
salva E3D "$(fx_event --organizer org.a@catraca.test --capacity 2 --price-cents 1000 --status published --name "ED3 $S")"; echo "E3D=$E3D"
marca
buy "$E3D" e31@example.com 4000000000000001; salva T31 "$(jget ticketId < "$TMPD/r.json")"
buy "$E3D" e32@example.com 4000000000000001; salva T32 "$(jget ticketId < "$TMPD/r.json")"
wait_status "$T31" confirmed 10
wait_status "$T32" confirmed 10
buy "$E3D" e3x@example.com 4000000000000001
gest orga UI-EDIT-03-0 "$E3D"
fpost orga UI-EDIT-03-a UI-EDIT-03-0 "/organizador/eventos/$E3D/editar" capacity=4
seguir orga UI-EDIT-03-a UI-EDIT-03-a2
psql_q "select capacity, occupied from events where id = '$E3D'"
seats "$E3D"
buy "$E3D" e3y@example.com 4000000000000001
gest orga UI-EDIT-03-b0 "$E3D"
fpost orga UI-EDIT-03-b UI-EDIT-03-b0 "/organizador/eventos/$E3D/editar" capacity=3
seguir orga UI-EDIT-03-b UI-EDIT-03-b2
psql_q "select capacity, occupied from events where id = '$E3D'"
seats "$E3D"
buy "$E3D" e3z@example.com 4000000000000001
salva E3R "$(fx_event --organizer org.a@catraca.test --capacity 5 --price-cents 1000 --status draft --name "ED3r $S")"; echo "E3R=$E3R"
gest orga UI-EDIT-03-c0 "$E3R"
fpost orga UI-EDIT-03-c UI-EDIT-03-c0 "/organizador/eventos/$E3R/editar" capacity=1
seguir orga UI-EDIT-03-c UI-EDIT-03-c2
psql_q "select capacity from events where id = '$E3R'"
fim_item UI-EDIT-03
