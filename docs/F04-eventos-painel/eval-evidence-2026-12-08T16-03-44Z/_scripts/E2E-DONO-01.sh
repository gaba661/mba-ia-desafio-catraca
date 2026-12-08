. /tmp/tmp.z8PEzqM5tX/env.sh && cd "$RAIZ"
set -v
salva XD "$(fx_event --organizer org.a@catraca.test --capacity 3 --price-cents 5000 --status draft --name "XA-d $S")"
salva XP "$(fx_event --organizer org.a@catraca.test --capacity 3 --price-cents 5000 --status published --name "XA-p $S" --venue "Sala XA $S")"
echo "XD=$XD XP=$XP"
marca
buy "$XP" xa@example.com 4000000000000001
salva TX "$(jget ticketId < "$TMPD/r.json")"; salva CX "$(jget code < "$TMPD/r.json")"; echo "TX=$TX CX=$CX"
wait_status "$TX" confirmed 10
snap "$XD" > "$TMPD/xd.snap"; snap "$XP" > "$TMPD/xp.snap"; tsnap "$XP" > "$TMPD/xp.tsnap"; item "$XP" > "$TMPD/xp.item"; cat "$TMPD/xd.snap" "$TMPD/xp.snap" "$TMPD/xp.tsnap" "$TMPD/xp.item"
Z=evt_aaaaaaaaaaaa
# passo 1
editar orgb E2E-DONO-01-e "$XP" "HACK $S" "$D30" "HACK $S" 1 '1,00'
editar orgb E2E-DONO-01-e0 "$Z" "HACK $S" "$D30" "HACK $S" 1 '1,00'
editar orgb E2E-DONO-01-i "$XP" "HACK $S" "$D30" "HACK $S" 0 '0'
editar orgb E2E-DONO-01-i0 "$Z" "HACK $S" "$D30" "HACK $S" 0 '0'
req orgb E2E-DONO-01-p -X POST "$WEB/organizador/eventos/$XD/publicar"
req orgb E2E-DONO-01-p0 -X POST "$WEB/organizador/eventos/$Z/publicar"
req orgb E2E-DONO-01-c -X POST "$WEB/organizador/eventos/$XP/cancelar"
req orgb E2E-DONO-01-c0 -X POST "$WEB/organizador/eventos/$Z/cancelar"
mesma E2E-DONO-01-e "$XP" E2E-DONO-01-e0 $Z
mesma E2E-DONO-01-i "$XP" E2E-DONO-01-i0 $Z
mesma E2E-DONO-01-p "$XD" E2E-DONO-01-p0 $Z
mesma E2E-DONO-01-c "$XP" E2E-DONO-01-c0 $Z
for k in e i p c; do echo "== $k"; semdados E2E-DONO-01-$k "XA-d $S" "XA-p $S" "Sala XA $S" "$CX" Confirmados Receita; done
# passo 2
editar par E2E-DONO-01-par-e "$XP" "HACK $S" "$D30" "HACK $S" 1 '1,00'
req par E2E-DONO-01-par-p -X POST "$WEB/organizador/eventos/$XD/publicar"
req par E2E-DONO-01-par-c -X POST "$WEB/organizador/eventos/$XP/cancelar"
req par E2E-DONO-01-par-n0 "$WEB/organizador/eventos/novo"
criar par E2E-DONO-01-par-n "XPAR $S" "$D30" "Local XPAR $S" 2 '10,00'
rm -f "$TMPD/vis.jar"; editar vis E2E-DONO-01-vis-e "$XP" "HACK $S" "$D30" "HACK $S" 1 '1,00'
vreq E2E-DONO-01-vis-p -X POST "$WEB/organizador/eventos/$XD/publicar"
vreq E2E-DONO-01-vis-c -X POST "$WEB/organizador/eventos/$XP/cancelar"
vreq E2E-DONO-01-vis-n0 "$WEB/organizador/eventos/novo"
rm -f "$TMPD/vis.jar"; criar vis E2E-DONO-01-vis-n "XVIS $S" "$D30" "Local XVIS $S" 2 '10,00'
for k in e p c n0 n; do echo "par-$k st=$(st E2E-DONO-01-par-$k) msg=$(has E2E-DONO-01-par-$k 'Acesso restrito a organizadores')"; done
for k in e p c n0 n; do echo "vis-$k st=$(st E2E-DONO-01-vis-$k) loc=$(locpath E2E-DONO-01-vis-$k)"; done
psql_q "select count(*) from events where name in ('XPAR $S','XVIS $S') or venue in ('Local XPAR $S','Local XVIS $S')"
snap "$XD" | cmp -s - "$TMPD/xd.snap" && echo xd-igual
snap "$XP" | cmp -s - "$TMPD/xp.snap" && echo xp-igual
tsnap "$XP" | cmp -s - "$TMPD/xp.tsnap" && echo xp-tsnap-igual
item "$XP" | cmp -s - "$TMPD/xp.item" && echo xp-item-igual
seats "$XD"
# passo 3
criar orgb E2E-DONO-01-b1 "E2 $S" "$D30" "Bar B $S" 1 '20,00'
salva XB "$(evid "E2 $S")"; echo "XB=$XB"
gest orgb E2E-DONO-01-b2 "$XB"
fpost orgb E2E-DONO-01-b3 E2E-DONO-01-b2 "/organizador/eventos/$XB/publicar"
salva XBL "$(idnome "E2 $S")"; echo "XBL=$XBL"
marca
buy "$XBL" c3@example.com 4000000000000001
salva TC3 "$(jget ticketId < "$TMPD/r.json")"
wait_status "$TC3" confirmed 10
[ "$XBL" = "$XB" ] && echo XBL=XB
psql_q "select u.email||'|'||e.status||'|'||e.capacity||'|'||e.price_cents from events e join users u on u.id = e.organizer_id where e.id = '$XB'"
gest orgb E2E-DONO-01-b4 "$XB"
painel E2E-DONO-01-b4
# passo 4
gest orga E2E-DONO-01-a1 "$XB"
gest orga E2E-DONO-01-a0 $Z
req orga E2E-DONO-01-a2 "$WEB/organizador"
mesma E2E-DONO-01-a1 "$XB" E2E-DONO-01-a0 $Z
semdados E2E-DONO-01-a1 "E2 $S" "Bar B $S" "20,00"
semdados E2E-DONO-01-a2 "E2 $S" "$XB"
fim_item E2E-DONO-01
