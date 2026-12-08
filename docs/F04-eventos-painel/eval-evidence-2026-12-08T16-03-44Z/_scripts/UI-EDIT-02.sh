. /tmp/tmp.z8PEzqM5tX/env.sh && cd "$RAIZ"
set -v
salva E2D "$(fx_event --organizer org.a@catraca.test --capacity 3 --price-cents 4000 --status published --name "ED2 $S")"; echo "E2D=$E2D"
marca
buy "$E2D" e2a@example.com 4000000000000003
buy "$E2D" e2b@example.com 4000000000000001
salva TB "$(jget ticketId < "$TMPD/r.json")"
wait_status "$TB" confirmed 10
psql_q "select occupied from events where id = '$E2D'"
gest orga UI-EDIT-02-0 "$E2D"
snap "$E2D" > "$TMPD/ed2.snap"; cat "$TMPD/ed2.snap"
echo "el antes de a: $(el)"
fpost orga UI-EDIT-02-a UI-EDIT-02-0 "/organizador/eventos/$E2D/editar" capacity=1 "name=ED2 mudou $S"
novas UI-EDIT-02-a UI-EDIT-02-0 "ED2 mudou $S"
volta UI-EDIT-02-a capacity 1
volta UI-EDIT-02-a name "ED2 mudou $S"
snap "$E2D" | cmp -s - "$TMPD/ed2.snap" && echo igual
seats "$E2D"
fpost orga UI-EDIT-02-b UI-EDIT-02-0 "/organizador/eventos/$E2D/editar" capacity=0
novas UI-EDIT-02-b UI-EDIT-02-0
volta UI-EDIT-02-b capacity 0
snap "$E2D" | cmp -s - "$TMPD/ed2.snap" && echo igual
echo "el final: $(el)"
psql_q "select coalesce(string_agg(buyer_email||':'||status, ',' order by buyer_email),'-') from tickets where event_id = '$E2D'"
fim_item UI-EDIT-02
