. /tmp/tmp.z8PEzqM5tX/env.sh && cd "$RAIZ"
set -v
tail -1 "$EV/_gates.txt"
grep -F -e '<== gate unit: ok' -e '<== gate integration: ok' -e '<== gate concurrency: ok' "$EV/_gates.txt"
grep -E 'Tests .*failed' "$EV/_gates.txt"; echo "(fim failed)"
grep -E '\|unit\| tests/unit/event-rules\.test\.ts \([1-9][0-9]* tests?\)' "$EV/_gates.txt"
grep -E '\|integration\| tests/integration/organizer-events\.test\.ts \([1-9][0-9]* tests?\)' "$EV/_gates.txt"
grep -E '\|integration\| tests/integration/dashboard\.test\.ts \([1-9][0-9]* tests?\)' "$EV/_gates.txt"
grep -E '\|concurrency\| tests/concurrency/capacity-edit\.test\.ts \([1-9][0-9]* tests?\)' "$EV/_gates.txt"
lim 30 docker ps -a --filter label=com.docker.compose.project=$PROJECT-gates -q; echo "(fim docker ps)"
grep -E '^\s*Tests ' "$EV/_gates.txt"
fim_item GATE-F04-01
