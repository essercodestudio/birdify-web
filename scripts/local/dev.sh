#!/bin/bash
# Sobe o ambiente LOCAL completo: MySQL (3307) + backend (3001) + frontend (3000).
# Ctrl+C derruba backend e frontend (o MySQL continua; parar: ~/mysql-local/stop.sh).
set -e
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"

"$HOME/mysql-local/start.sh"

for p in 3000 3001; do
  if lsof -nP -iTCP:$p -sTCP:LISTEN >/dev/null 2>&1; then
    echo "Porta $p já está em uso. Feche o processo antes (lsof -nP -iTCP:$p)."
    exit 1
  fi
done

trap 'exit 0' INT TERM
trap 'echo; echo "Derrubando backend e frontend..."; trap - EXIT; kill 0' EXIT

(cd "$ROOT/backend" && npm run dev 2>&1 | sed -u 's/^/[api] /') &
# CI=true impede o react-scripts de encerrar quando o stdin não é terminal.
(cd "$ROOT/frontend" && CI=true npm start 2>&1 | sed -u 's/^/[web] /') &

echo ""
echo "LOCAL subindo -> abra http://localhost:3000 (não use 127.0.0.1)"
echo "Logins de teste: ver docs/FLUXO_DE_TRABALHO.md"
echo ""
wait
