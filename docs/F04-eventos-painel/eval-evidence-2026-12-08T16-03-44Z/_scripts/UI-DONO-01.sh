. /tmp/tmp.z8PEzqM5tX/env.sh && cd "$RAIZ"
set -v
criar orga UI-DONO-01-ca "DONOa $S" "$D30" "Casa A $S" 2 '100,00'
criar orgb UI-DONO-01-cb "DONOb $S" "$D30" "Casa B $S" 2 '100,00'
salva DA "$(evid "DONOa $S")"; salva DB "$(evid "DONOb $S")"; echo "DA=$DA DB=$DB"
req orgb UI-DONO-01-b "$WEB/organizador"
req orga UI-DONO-01-a "$WEB/organizador"
has UI-DONO-01-b "DONOb $S"
semdados UI-DONO-01-b "DONOa $S" "Casa A $S" "$DA"
has UI-DONO-01-a "DONOa $S"
semdados UI-DONO-01-a "DONOb $S" "Casa B $S" "$DB"
psql_q "select u.email from events e join users u on u.id = e.organizer_id where e.id in ('$DA','$DB') order by e.name"
fim_item UI-DONO-01
