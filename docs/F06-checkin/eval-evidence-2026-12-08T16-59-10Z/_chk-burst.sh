rm -f "$EV"/E2E-CHK-03-"$RODADA"-*.html
seq 10 | xargs -P 10 -I{} curl -s --max-time 10 -L -b "$TMPD/orga.jar" \
  -o "$EV/E2E-CHK-03-$RODADA-{}.html" -w "%{http_code}\n" \
  --data-urlencode "code=$CODIGO" "$WEB/organizador/eventos/$EVENTO/checkin" | sort | uniq -c
