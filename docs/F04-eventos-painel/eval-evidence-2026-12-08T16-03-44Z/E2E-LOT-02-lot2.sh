seq 10 | xargs -P 10 -I{} curl -s --max-time 10 -o /dev/null -w "%{http_code}\n" \
  -X POST "$API/api/partner/events/$EVL/purchases" \
  -H "X-Api-Key: $KEY" -H "Content-Type: application/json" \
  -d '{"buyerEmail":"lot{}@example.com","cardNumber":"4000000000000001"}' | sort | uniq -c
