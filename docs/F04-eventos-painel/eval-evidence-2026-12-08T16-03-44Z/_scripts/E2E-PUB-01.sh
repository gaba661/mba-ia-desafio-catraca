. /tmp/tmp.z8PEzqM5tX/env.sh && cd "$RAIZ"
set -v
criar orga E2E-PUB-01-c "E1 $S" "$D35" "Clube $S" 2 '100,00'
salva PE1 "$(evid "E1 $S")"; echo "PE1=$PE1"
seats "$PE1"
curl -s --max-time 10 -H "X-Api-Key: $KEY" "$API/api/partner/events" > "$EV/E2E-PUB-01-l1.json"
grep -F -c "$PE1" "$EV/E2E-PUB-01-l1.json"
gest orga E2E-PUB-01-g "$PE1"
fpost orga E2E-PUB-01-p E2E-PUB-01-g "/organizador/eventos/$PE1/publicar"
seguir orga E2E-PUB-01-p E2E-PUB-01-p2
psql_q "select status from events where id = '$PE1'"
item "$PE1"
echo "esperado: {\"id\":\"$PE1\",\"name\":\"E1 $S\",\"startsAt\":\"$D35:00-03:00\",\"priceCents\":10000,\"availableSeats\":2}"
buy "$PE1" e1@example.com 4000000000000001
seats "$PE1"
fim_item E2E-PUB-01
