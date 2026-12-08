. /tmp/tmp.z8PEzqM5tX/env.sh && cd "$RAIZ"
set -v
salva DO "$(fx_event --organizer org.a@catraca.test --capacity 4 --price-cents 12345 --status published --name "DONO $S" --venue "Rua Sigilosa $S")"; echo "DO=$DO"
marca
buy "$DO" dono@example.com 4000000000000001
salva TD "$(jget ticketId < "$TMPD/r.json")"; salva CD "$(jget code < "$TMPD/r.json")"; echo "TD=$TD CD=$CD"
wait_status "$TD" confirmed 10
gest orga UI-DONO-02-a "$DO"
has UI-DONO-02-a "DONO $S"
painel UI-DONO-02-a
gest orgb UI-DONO-02-b "$DO"
gest orgb UI-DONO-02-b0 evt_aaaaaaaaaaaa
gest orgb UI-DONO-02-b1 nao-existe
gest par UI-DONO-02-p "$DO"
vreq UI-DONO-02-v "$WEB/organizador/eventos/$DO"
mesma UI-DONO-02-b "$DO" UI-DONO-02-b0 evt_aaaaaaaaaaaa
mesma UI-DONO-02-b "$DO" UI-DONO-02-b1 nao-existe
for b in UI-DONO-02-b UI-DONO-02-p UI-DONO-02-v; do echo "== $b"; semdados $b "DONO $S" "Rua Sigilosa $S" "123,45" "$CD" Confirmados Pendentes Check-ins "Vagas disponíveis" Receita Estornados; echo "capacity=$(tem $b "$(attr name capacity)")"; done
st UI-DONO-02-p; has UI-DONO-02-p 'Acesso restrito a organizadores'
st UI-DONO-02-v; locpath UI-DONO-02-v
fim_item UI-DONO-02
