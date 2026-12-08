. /tmp/tmp.z8PEzqM5tX/env.sh && cd "$RAIZ"
set -v
salva C1E "$(fx_event --organizer org.a@catraca.test --capacity 3 --price-cents 2000 --status published --name "CANC1 $S")"; echo "C1E=$C1E"
gest orga UI-CANC-01-0 "$C1E"
tem UI-CANC-01-0 "$(attr action /organizador/eventos/$C1E/cancelar)"
seats "$C1E"
fpost orga UI-CANC-01-a UI-CANC-01-0 "/organizador/eventos/$C1E/cancelar"
seguir orga UI-CANC-01-a UI-CANC-01-a2
psql_q "select status, cancelled_at is not null, occupied from events where id = '$C1E'"
seats "$C1E"
buy "$C1E" c1@example.com 4000000000000001
gest orga UI-CANC-01-b "$C1E"
for a in editar publicar cancelar; do echo "$a=$(tem UI-CANC-01-b "$(attr action /organizador/eventos/$C1E/$a)")"; done
tem UI-CANC-01-b "$(attr name capacity)"
painel UI-CANC-01-b
snapr "$C1E" > "$TMPD/c1.snapr"; tsnap "$C1E" > "$TMPD/c1.tsnap"; cat "$TMPD/c1.snapr" "$TMPD/c1.tsnap"
req orga UI-CANC-01-c -X POST "$WEB/organizador/eventos/$C1E/cancelar"
snapr "$C1E" | cmp -s - "$TMPD/c1.snapr" && echo snapr-igual
tsnap "$C1E" | cmp -s - "$TMPD/c1.tsnap" && echo tsnap-igual
fim_item UI-CANC-01
