. /tmp/tmp.z8PEzqM5tX/env.sh && cd "$RAIZ"
set -v
salva C2E "$(fx_event --organizer org.a@catraca.test --capacity 3 --price-cents 2000 --status published --name "CANC2 $S")"; echo "C2E=$C2E"
marca
buy "$C2E" c2@example.com 4000000000000001; salva TC2 "$(jget ticketId < "$TMPD/r.json")"
wait_status "$TC2" confirmed 10
req orga UI-CANC-02-0 -X POST "$WEB/organizador/eventos/$C2E/cancelar"
seguir orga UI-CANC-02-0 UI-CANC-02-02
psql_q "select status from events where id = '$C2E'"
salva C2F "$(fx_event --organizer org.a@catraca.test --capacity 3 --price-cents 2000 --status cancelled --name "CANC2f $S")"; echo "C2F=$C2F"
sleep 3
snap "$C2E" > "$TMPD/c2e.snap"; tsnap "$C2E" > "$TMPD/c2e.tsnap"; snap "$C2F" > "$TMPD/c2f.snap"; cat "$TMPD/c2e.snap" "$TMPD/c2e.tsnap" "$TMPD/c2f.snap"
for id in "$C2E" "$C2F"; do editar orga UI-CANC-02-e-$id $id "Volta $S" "$D30" "Volta $S" 10 '99,00'; req orga UI-CANC-02-p-$id -X POST "$WEB/organizador/eventos/$id/publicar"; done
snap "$C2E" | cmp -s - "$TMPD/c2e.snap" && echo c2e-snap-igual
snap "$C2F" | cmp -s - "$TMPD/c2f.snap" && echo c2f-snap-igual
tsnap "$C2E" | cmp -s - "$TMPD/c2e.tsnap" && echo c2e-tsnap-igual
tsnap "$C2E"
for id in "$C2E" "$C2F"; do echo "$id seats=$(seats $id)"; buy $id c2x@example.com 4000000000000001; done
gest orga UI-CANC-02-g "$C2E"
for a in editar publicar; do echo "$a=$(tem UI-CANC-02-g "$(attr action /organizador/eventos/$C2E/$a)")"; done
for n in startsAt capacity price; do echo "$n=$(tem UI-CANC-02-g "$(attr name $n)")"; done
fim_item UI-CANC-02
