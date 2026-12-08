. /tmp/tmp.z8PEzqM5tX/env.sh && cd "$RAIZ"
for r in 1 2 3; do salva LR$r "$(fx_event --organizer org.a@catraca.test --capacity 5 --price-cents 1000 --status published --name "LOT2-$r $S")"; done
echo "LR1=$LR1 LR2=$LR2 LR3=$LR3"
for r in 1 2 3; do
  eval "ID=\$LR$r"; echo "== rodada $r ($ID)"
  gest orga E2E-LOT-02-g$r "$ID"
  export EVL="$ID"; bg lot2r$r sh "$TMPD/lot2.sh"
  echo "edicao status=$(fpost orga E2E-LOT-02-e$r E2E-LOT-02-g$r "/organizador/eventos/$ID/editar" capacity=3)"
  espera lot2r$r 60
  grep -v '^exit=' "$EV/_lot2r$r.txt" | awk '{print $1, $2}'
  psql_q "select capacity||'|'||occupied from events where id = '$ID'"
done
psql_q "select count(*) from events where id in ('$LR1','$LR2','$LR3') and occupied > capacity"
fim_item E2E-LOT-02
