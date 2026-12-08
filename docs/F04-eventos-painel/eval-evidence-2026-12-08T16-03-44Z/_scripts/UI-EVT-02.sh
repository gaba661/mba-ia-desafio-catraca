. /tmp/tmp.z8PEzqM5tX/env.sh && cd "$RAIZ"
set -v
req orga UI-EVT-02-0 "$WEB/organizador/eventos/novo"
criar orga UI-EVT-02-a "EVT2a $S" "$ONTEM" "Local EVT2 $S" 2 '100,00'
novas UI-EVT-02-a UI-EVT-02-0 "EVT2a $S" "Local EVT2 $S"
volta UI-EVT-02-a startsAt "$ONTEM"
volta UI-EVT-02-a name "EVT2a $S"
criar orga UI-EVT-02-b "EVT2b $S" "$HA2" "Local EVT2 $S" 2 '100,00'
novas UI-EVT-02-b UI-EVT-02-0 "EVT2b $S" "Local EVT2 $S"
volta UI-EVT-02-b startsAt "$HA2"
psql_q "select count(*) from events where name in ('EVT2a $S','EVT2b $S')"
criar orga UI-EVT-02-c "EVT2c $S" "$(dia 1)" "Local EVT2 $S" 2 '100,00'
seguir orga UI-EVT-02-c UI-EVT-02-c2
psql_q "select status from events where name = 'EVT2c $S'"
fim_item UI-EVT-02
