. /tmp/tmp.z8PEzqM5tX/env.sh && cd "$RAIZ"
set -v
req orga UI-EVT-01-0 "$WEB/organizador/eventos/novo"
tem UI-EVT-01-0 "$(attr action /organizador/eventos/novo)"
for n in name startsAt venue capacity price; do echo "$n: $(tem UI-EVT-01-0 "$(attr name $n)")"; done
OB=$(psql_q "select id from users where email = 'org.b@catraca.test'"); echo "OB=$OB"
criar orga UI-EVT-01-a "EVT1a $S" "$D30" "Bar do Teste $S" 2 100
criar orga UI-EVT-01-b "EVT1b $S" "$D30" "Bar do Teste $S" 2 '100,00'
criar orga UI-EVT-01-c "EVT1c $S" "$D30" "Bar do Teste $S" 2 '100.00'
criar orga UI-EVT-01-d "EVT1d $S" "$D30" "Bar do Teste $S" 2 '100,00' --data-urlencode status=published --data-urlencode "organizerId=$OB" --data-urlencode "organizer_id=$OB"
criar orga UI-EVT-01-e "EVT1e $S" "$D30" "Bar do Teste $S" 1 '0,01'
for k in a b c d e; do echo "$k loc=$(loc UI-EVT-01-$k)"; done
seguir orga UI-EVT-01-a UI-EVT-01-a2
has UI-EVT-01-a2 "EVT1a $S"
for k in b c d e; do seguir orga UI-EVT-01-$k UI-EVT-01-${k}2; done
psql_q "select e.name||'|'||u.email||'|'||e.status||'|'||e.capacity||'|'||e.price_cents||'|'||e.occupied||'|'||to_char(e.starts_at at time zone 'America/Sao_Paulo','YYYY-MM-DD\"T\"HH24:MI')||'|'||(e.published_at is null) from events e join users u on u.id = e.organizer_id where e.name like 'EVT1_ $S' order by e.name"
echo "esperado D30=$D30 S=$S"
for k in a b c d e; do i=$(evid "EVT1$k $S"); echo "$k id=$i seats=$(seats "$i")"; done
buy "$(evid "EVT1a $S")" x@example.com 4000000000000001
req orga UI-EVT-01-l "$WEB/organizador"
for k in a b c d e; do echo "lista $k: $(has UI-EVT-01-l "EVT1$k $S")"; done
fim_item UI-EVT-01
