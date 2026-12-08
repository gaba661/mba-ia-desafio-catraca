. /tmp/tmp.z8PEzqM5tX/env.sh && cd "$RAIZ"
set -v
criar orga UI-PUB-01-c "PUB1 $S" "$D30" "Palco $S" 3 '100.00'
salva P1 "$(evid "PUB1 $S")"; echo "P1=$P1"
gest orga UI-PUB-01-0 "$P1"
seats "$P1"
fpost orga UI-PUB-01-a UI-PUB-01-0 "/organizador/eventos/$P1/publicar"
cat "$EV/UI-PUB-01-a.corpo"; echo
seguir orga UI-PUB-01-a UI-PUB-01-a2
psql_q "select status, published_at is not null from events where id = '$P1'"
item "$P1"
echo "esperado: {\"id\":\"$P1\",\"name\":\"PUB1 $S\",\"startsAt\":\"$D30:00-03:00\",\"priceCents\":10000,\"availableSeats\":3}"
gest orga UI-PUB-01-b "$P1"
echo "cancelar=$(tem UI-PUB-01-b "$(attr action /organizador/eventos/$P1/cancelar)") publicar=$(tem UI-PUB-01-b "$(attr action /organizador/eventos/$P1/publicar)") editar=$(tem UI-PUB-01-b "$(attr action /organizador/eventos/$P1/editar)")"
snapr "$P1" > "$TMPD/p1.snapr"; tsnap "$P1" > "$TMPD/p1.tsnap"; cat "$TMPD/p1.snapr" "$TMPD/p1.tsnap"
req orga UI-PUB-01-c2 -X POST "$WEB/organizador/eventos/$P1/publicar"
snapr "$P1" | cmp -s - "$TMPD/p1.snapr" && echo snapr-igual
tsnap "$P1" | cmp -s - "$TMPD/p1.tsnap" && echo tsnap-igual
buy "$P1" pub@example.com 4000000000000001
fim_item UI-PUB-01
