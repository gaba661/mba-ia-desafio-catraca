. /tmp/tmp.z8PEzqM5tX/env.sh && cd "$RAIZ"
set -v
salva LAD "$(fx_event --organizer org.a@catraca.test --capacity 2 --price-cents 1000 --status draft --name "LA-d $S")"
salva LAP "$(fx_event --organizer org.a@catraca.test --capacity 2 --price-cents 1000 --status published --name "LA-p $S")"
salva LAC "$(fx_event --organizer org.a@catraca.test --capacity 2 --price-cents 1000 --status cancelled --name "LA-c $S")"
salva LB "$(fx_event --organizer org.b@catraca.test --capacity 2 --price-cents 1000 --status published --name "LB $S")"
echo "LAD=$LAD LAP=$LAP LAC=$LAC LB=$LB"
req orga UI-LISTA-01-a "$WEB/organizador"
for n in "LA-d $S" "LA-p $S" "LA-c $S"; do echo "$n: $(has UI-LISTA-01-a "$n")"; done
for i in "$LAD" "$LAP" "$LAC" novo; do echo "href $i: $(tem UI-LISTA-01-a "$(attr href /organizador/eventos/$i)")"; done
semdados UI-LISTA-01-a "LB $S" "$LB"
grep -oE '/organizador/eventos/evt_[a-z2-7]{12}' "$EV/UI-LISTA-01-a.html" | sed 's#.*/##' | sort -u > "$TMPD/lista.ids"; cp "$TMPD/lista.ids" "$EV/UI-LISTA-01-lista.ids"; wc -l < "$TMPD/lista.ids"
psql_q "select count(*) from events e join users u on u.id = e.organizer_id where u.email <> 'org.a@catraca.test' and e.id = any(string_to_array('$(tr '\n' ',' < "$TMPD/lista.ids")', ','))"
fim_item UI-LISTA-01
