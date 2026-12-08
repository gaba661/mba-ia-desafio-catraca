. /tmp/tmp.z8PEzqM5tX/env.sh && cd "$RAIZ"
req orga UI-EVT-03-0 "$WEB/organizador/eventos/novo"
t() { k=$1; f=$2; v=$3; N="EVT3$k $S"; Dt="$D30"; L="Local EVT3 $S"; C=2; P='100,00'
  case $f in capacity) C=$v;; price) P=$v;; name) N=$v;; venue) L=$v;; startsAt) Dt=$v;; esac
  echo "== $k ($f='$v')"; echo "status=$(criar orga UI-EVT-03-$k "$N" "$Dt" "$L" "$C" "$P")"
  echo "novas:"; novas UI-EVT-03-$k UI-EVT-03-0 "EVT3$k $S" "Local EVT3 $S"; volta UI-EVT-03-$k $f "$v"; }
t a capacity 0; t b capacity -1; t c capacity 1.5; t d capacity abc; t e capacity ''
t f price 0; t g price '0,00'; t h price -10; t i price abc; t j price ''; t k price '10,999'
t l name '   '; t m venue ''; t n startsAt ''; t o startsAt 'amanhã'
echo "== contagem"; psql_q "select count(*) from events where name like 'EVT3% $S' or venue = 'Local EVT3 $S'"
fim_item UI-EVT-03
