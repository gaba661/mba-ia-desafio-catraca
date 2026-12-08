. /tmp/tmp.z8PEzqM5tX/env.sh && cd "$RAIZ"
set -v
criar orga UI-GEST-01-c "GEST-D $S" "$D30" "Sala D $S" 4 '100,00'
salva GD "$(evid "GEST-D $S")"
salva GP "$(fx_event --organizer org.a@catraca.test --capacity 6 --price-cents 2500 --status published --name "GEST-P $S" --venue "Sala P $S" --starts-at "$D40:00-03:00")"
echo "GD=$GD GP=$GP"
gest orga UI-GEST-01-d "$GD"
gest orga UI-GEST-01-p "$GP"
for b in d p; do echo "$b CC=$(hdr UI-GEST-01-$b Cache-Control) CT=$(hdr UI-GEST-01-$b Content-Type)"; done
echo "d: $(has UI-GEST-01-d "GEST-D $S") $(has UI-GEST-01-d "Sala D $S") naoP=$(has UI-GEST-01-d "GEST-P $S")"
echo "p: $(has UI-GEST-01-p "GEST-P $S") $(has UI-GEST-01-p "Sala P $S") naoD=$(has UI-GEST-01-p "GEST-D $S")"
tem UI-GEST-01-d "$(attr action /organizador/eventos/$GD/editar)"
for c in name venue capacity price startsAt; do echo "d.$c=$(campo UI-GEST-01-d $c)"; done
campo UI-GEST-01-d price | grep -Ec '^100([.,]00?)?$'
campo UI-GEST-01-d startsAt | grep -Fc "$D30"
tem UI-GEST-01-p "$(attr action /organizador/eventos/$GP/editar)"
for c in name venue capacity price startsAt; do echo "p.$c=$(campo UI-GEST-01-p $c)"; done
campo UI-GEST-01-p price | grep -Ec '^25([.,]00?)?$'
campo UI-GEST-01-p startsAt | grep -Fc "$D40"
echo "d publicar=$(tem UI-GEST-01-d "$(attr action /organizador/eventos/$GD/publicar)") cancelar=$(tem UI-GEST-01-d "$(attr action /organizador/eventos/$GD/cancelar)")"
echo "p cancelar=$(tem UI-GEST-01-p "$(attr action /organizador/eventos/$GP/cancelar)") publicar=$(tem UI-GEST-01-p "$(attr action /organizador/eventos/$GP/publicar)")"
painel UI-GEST-01-d
painel UI-GEST-01-p
fim_item UI-GEST-01
