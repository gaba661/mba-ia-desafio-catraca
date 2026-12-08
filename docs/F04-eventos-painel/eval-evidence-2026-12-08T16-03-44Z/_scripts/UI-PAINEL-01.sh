. /tmp/tmp.z8PEzqM5tX/env.sh && cd "$RAIZ"
set -v
criar orga UI-PAINEL-01-c "PAI1 $S" "$D30" "Galpão $S" 7 '12,34'
salva PA "$(evid "PAI1 $S")"; echo "PA=$PA"
salva PC "$(fx_event --organizer org.a@catraca.test --capacity 4 --price-cents 1000 --status cancelled --name "PAI1c $S")"; echo "PC=$PC"
gest orga UI-PAINEL-01-a "$PA"
painel UI-PAINEL-01-a
fpost orga UI-PAINEL-01-p UI-PAINEL-01-a "/organizador/eventos/$PA/publicar"
seguir orga UI-PAINEL-01-p UI-PAINEL-01-p2
psql_q "select status from events where id = '$PA'"
gest orga UI-PAINEL-01-b "$PA"
painel UI-PAINEL-01-b
gest orga UI-PAINEL-01-c2 "$PC"
painel UI-PAINEL-01-c2
fim_item UI-PAINEL-01
