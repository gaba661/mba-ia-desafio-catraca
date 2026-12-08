. /tmp/tmp.z8PEzqM5tX/env.sh && cd "$RAIZ"
set -v
criar orga E2E-PAINEL-02-c "PN2 $S" "$D35" "Clube 2 $S" 2 '100,00'
salva N2 "$(evid "PN2 $S")"; echo "N2=$N2"
gest orga E2E-PAINEL-02-g "$N2"
fpost orga E2E-PAINEL-02-p E2E-PAINEL-02-g "/organizador/eventos/$N2/publicar"
psql_q "select status from events where id = '$N2'"
marca; buy "$N2" p1@example.com 4000000000000001; salva Q1 "$(jget ticketId < "$TMPD/r.json")"; wait_status "$Q1" confirmed 10
marca; buy "$N2" p2@example.com 4000000000000002; salva Q2 "$(jget ticketId < "$TMPD/r.json")"; wait_status "$Q2" declined 10
marca; buy "$N2" p3@example.com 4000000000000001; salva Q3 "$(jget ticketId < "$TMPD/r.json")"; wait_status "$Q3" confirmed 10
seats "$N2"
gest orga E2E-PAINEL-02-0 "$N2"
snap "$N2" > "$TMPD/n2.snap"; cat "$TMPD/n2.snap"
fpost orga E2E-PAINEL-02-a E2E-PAINEL-02-0 "/organizador/eventos/$N2/editar" capacity=1
novas E2E-PAINEL-02-a E2E-PAINEL-02-0
volta E2E-PAINEL-02-a capacity 1
snap "$N2" | cmp -s - "$TMPD/n2.snap" && echo igual
fpost orga E2E-PAINEL-02-b E2E-PAINEL-02-0 "/organizador/eventos/$N2/editar" 'price=150,00' capacity=3
seguir orga E2E-PAINEL-02-b E2E-PAINEL-02-b2
psql_q "select capacity, price_cents from events where id = '$N2'"
item "$N2"
marca; buy "$N2" p4@example.com 4000000000000001; salva Q4 "$(jget ticketId < "$TMPD/r.json")"; wait_status "$Q4" confirmed 10
gest orga E2E-PAINEL-02-d "$N2"
painel E2E-PAINEL-02-d
psql_q "select id||':'||price_cents from tickets where event_id = '$N2' and status = 'confirmed' order by created_at"
echo "Q1=$Q1 Q3=$Q3 Q4=$Q4"
fim_item E2E-PAINEL-02
