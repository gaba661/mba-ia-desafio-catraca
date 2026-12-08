#!/usr/bin/env bash
# npm run burst -- [--api URL] [--key K] [--rounds N]
# Rajada do passo 15 do Fluxo do avaliador, repetida em eventos novos (R07). Para cada rodada: cria um evento
# publicado de lotação 5 (npm run fixture, no produto de pé deste checkout), roda o comando LITERAL do
# enunciado (seq 30 | xargs -P 30 … | sort | uniq -c), exige exatamente "5 202" e "25 409" e confere, em até
# 10 s, availableSeats 0 na listagem da API. Sai ≠ 0 se alguma rodada falhar.
# Endereço: --api, senão API, senão WEB, senão a porta do app de pé, senão http://localhost:4300.
# Rodadas: --rounds, senão BURST_ROUNDS, senão 10. Bash 3.2, sem GNU-only (Linux e macOS).
set -u

cd "$(dirname "$0")/.." || exit 2

ROUNDS="${BURST_ROUNDS:-10}"
KEY="${KEY:-pk_catraca_demo_7f3a9c2e51d84b06}"
API_ARG=""
while [ $# -gt 0 ]; do
  case "$1" in
    --api) API_ARG="${2:-}"; shift 2 ;;
    --web) [ -z "$API_ARG" ] && API_ARG="${2:-}"; shift 2 ;;
    --key) KEY="${2:-}"; shift 2 ;;
    --rounds) ROUNDS="${2:-}"; shift 2 ;;
    *) echo "burst: argumento desconhecido: $1" >&2
       echo "uso: npm run burst -- [--api URL] [--key K] [--rounds N]" >&2; exit 2 ;;
  esac
done

if [ -n "$API_ARG" ]; then
  API="$API_ARG"
elif [ -n "${API:-}" ]; then
  :
elif [ -n "${WEB:-}" ]; then
  API="$WEB"
else
  PORT=$(docker compose port app 3000 2>/dev/null | head -n 1 | sed -n 's/.*:\([0-9][0-9]*\)$/\1/p')
  if [ -n "$PORT" ]; then API="http://localhost:$PORT"; else API="http://localhost:4300"; fi
fi
API="${API%/}"

case "$ROUNDS" in ''|*[!0-9]*) echo "burst: número de rodadas inválido: $ROUNDS" >&2; exit 2 ;; esac
[ "$ROUNDS" -ge 1 ] || { echo "burst: número de rodadas precisa ser ≥ 1" >&2; exit 2; }

if ! curl -s -f -o /dev/null --max-time 5 "$API/health"; then
  echo "burst: produto fora do ar em $API/health. Rode npm run up." >&2
  exit 2
fi

STAMP=$(date +%Y%m%d%H%M%S)
EXPECTED="5 202,25 409"
echo "burst: $ROUNDS rodada(s) contra $API (lotação 5, 30 compras simultâneas cada)" >&2

# availableSeats do evento na listagem da API (objetos planos: um por linha depois de quebrar em '{').
seats_of() {
  curl -s --max-time 10 -H "X-Api-Key: $KEY" "$API/api/partner/events" \
    | tr '{' '\n' | grep "\"id\":\"$1\"" | sed -n 's/.*"availableSeats":\([0-9][0-9]*\).*/\1/p'
}

failed=0
i=1
while [ "$i" -le "$ROUNDS" ]; do
  NAME="Rajada $STAMP-$i"
  JSON=$(npm run -s fixture -- event --capacity 5 --price-cents 1000 --status published --name "$NAME" 2>&1 | tail -n 1)
  E4=$(printf '%s\n' "$JSON" | sed -n 's/.*"id":"\([^"]*\)".*/\1/p')
  if [ -z "$E4" ]; then
    echo "RODADA $i: FALHOU — fixture não criou o evento: $JSON"
    failed=$((failed + 1)); i=$((i + 1)); continue
  fi

  # Comando literal do passo 15 do enunciado.
  OUT=$(seq 30 | xargs -P 30 -I{} curl -s -o /dev/null -w "%{http_code}\n" \
    -X POST "$API/api/partner/events/$E4/purchases" \
    -H "X-Api-Key: $KEY" -H "Content-Type: application/json" \
    -d '{"buyerEmail":"carga{}@example.com","cardNumber":"4000000000000001"}' | sort | uniq -c)
  GOT=$(printf '%s\n' "$OUT" | awk 'NF { printf "%s%s %s", sep, $1, $2; sep="," }')

  SEATS=""
  if [ "$GOT" = "$EXPECTED" ]; then
    t=0
    while [ "$t" -le 10 ]; do
      SEATS=$(seats_of "$E4")
      [ "$SEATS" = "0" ] && break
      sleep 1; t=$((t + 1))
    done
  fi

  if [ "$GOT" = "$EXPECTED" ] && [ "$SEATS" = "0" ]; then
    echo "RODADA $i: OK — $E4: $GOT; availableSeats 0"
  else
    echo "RODADA $i: FALHOU — $E4: [$GOT] (esperado [$EXPECTED]); availableSeats ${SEATS:-não conferido}"
    failed=$((failed + 1))
  fi
  i=$((i + 1))
done

echo "RESUMO: $((ROUNDS - failed))/$ROUNDS rodadas OK"
[ "$failed" -eq 0 ]
