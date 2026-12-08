. /tmp/tmp.z8PEzqM5tX/env.sh && cd "$RAIZ"
set -v
criar orga E2E-PAINEL-03-c "PN3 $S" "$D30" "Estádio $S" 5 '10,00'
salva E4 "$(evid "PN3 $S")"; echo "E4=$E4"
gest orga E2E-PAINEL-03-g "$E4"
fpost orga E2E-PAINEL-03-p E2E-PAINEL-03-g "/organizador/eventos/$E4/publicar"
psql_q "select status from events where id = '$E4'"
cat > "$TMPD/burst-painel.sh" <<'EOF'
seq 30 | xargs -P 30 -I{} curl -s --max-time 10 -o /dev/null -w "%{http_code}\n" \
  -X POST "$API/api/partner/events/$E4/purchases" \
  -H "X-Api-Key: $KEY" -H "Content-Type: application/json" \
  -d '{"buyerEmail":"carga{}@example.com","cardNumber":"4000000000000001"}' | sort | uniq -c
EOF
bg burstp sh "$TMPD/burst-painel.sh"
espera burstp 60
cat "$EV/_burstp.txt"
salva T_REF "$(sed -n 's/^exit=[0-9]* fim=\([0-9]*\).*/\1/p' "$EV/_burstp.txt")"
espera_painel orga E2E-PAINEL-03-a "$E4" 'Confirmados=5|Pendentes=0|Check-ins=0|Vagas disponíveis=0|Receita=R$ 50,00|Estornados=0' 10
painel E2E-PAINEL-03-a
grep -v '^exit=' "$EV/_burstp.txt" | awk '{print $1, $2}'
psql_q "select occupied, capacity from events where id = '$E4'"
fim_item E2E-PAINEL-03
