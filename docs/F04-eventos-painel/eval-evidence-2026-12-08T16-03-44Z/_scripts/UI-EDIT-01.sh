. /tmp/tmp.z8PEzqM5tX/env.sh && cd "$RAIZ"
set -v
criar orga UI-EDIT-01-c "ED1 $S" "$D30" "Teatro $S" 4 '40,00'
salva E1D "$(evid "ED1 $S")"; echo "E1D=$E1D"
gest orga UI-EDIT-01-0 "$E1D"
snap "$E1D" > "$TMPD/ed1.snap"; cat "$TMPD/ed1.snap"
fpost orga UI-EDIT-01-a UI-EDIT-01-0 "/organizador/eventos/$E1D/editar" "startsAt=$ONTEM"
novas UI-EDIT-01-a UI-EDIT-01-0 "ED1 $S" "Teatro $S"
volta UI-EDIT-01-a startsAt "$ONTEM"
snap "$E1D" | cmp -s - "$TMPD/ed1.snap" && echo igual
fpost orga UI-EDIT-01-b UI-EDIT-01-0 "/organizador/eventos/$E1D/editar" "startsAt=$HA2"
novas UI-EDIT-01-b UI-EDIT-01-0 "ED1 $S" "Teatro $S"
volta UI-EDIT-01-b startsAt "$HA2"
snap "$E1D" | cmp -s - "$TMPD/ed1.snap" && echo igual
salva D12 "$(dia 12 19:30)"
fpost orga UI-EDIT-01-c UI-EDIT-01-0 "/organizador/eventos/$E1D/editar" "name=ED1 novo $S" "venue=Outro local $S" "startsAt=$D12" capacity=6 price=45.50
seguir orga UI-EDIT-01-c UI-EDIT-01-c3
psql_q "select name||'|'||venue||'|'||to_char(starts_at at time zone 'America/Sao_Paulo','YYYY-MM-DD\"T\"HH24:MI')||'|'||capacity||'|'||price_cents||'|'||status from events where id = '$E1D'"
echo "esperado: ED1 novo $S|Outro local $S|$D12|6|4550|draft"
gest orga UI-EDIT-01-c2 "$E1D"
has UI-EDIT-01-c2 "ED1 novo $S"
psql_q "update events set starts_at = now() - interval '1 day' where id = '$E1D'"
gest orga UI-EDIT-01-d0 "$E1D"
snap "$E1D" > "$TMPD/ed1d.snap"; cat "$TMPD/ed1d.snap"
fpost orga UI-EDIT-01-d UI-EDIT-01-d0 "/organizador/eventos/$E1D/editar" "name=ED1 outro $S"
novas UI-EDIT-01-d UI-EDIT-01-d0 "ED1 outro $S" "ED1 novo $S" "Outro local $S"
volta UI-EDIT-01-d name "ED1 outro $S"
snap "$E1D" | cmp -s - "$TMPD/ed1d.snap" && echo igual
fim_item UI-EDIT-01
