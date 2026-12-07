#!/bin/bash
# Sobe o ambiente LOCAL completo: MySQL (3307) + backend (3001) + frontend (3000).
# Ctrl+C derruba backend e frontend (o MySQL continua; parar: ~/mysql-local/stop.sh).
#
# Uso:
#   ./scripts/local/dev.sh          -> banco do .env (golf_db, cópia de produção)
#   ./scripts/local/dev.sh --zero   -> banco golf_db_dev (criado do zero por novo-banco.sh)
set -e
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"

"$HOME/mysql-local/start.sh"

if [ "$1" = "--zero" ]; then
  # dotenv não sobrescreve variável já definida, então o backend usa este banco.
  export DB_NAME=golf_db_dev
  PWD_="$(tr -d '\r' < "$ROOT/backend/.env" | grep '^DB_PASSWORD=' | cut -d= -f2-)"
  if ! MYSQL_PWD="$PWD_" "$HOME/mysql-local/server/bin/mysql" -h127.0.0.1 -P3307 -uroot -N \
       -e "SHOW DATABASES LIKE 'golf_db_dev'" | grep -q .; then
    echo "Banco golf_db_dev não existe. Crie antes: ./scripts/local/novo-banco.sh"
    exit 1
  fi
  echo "Usando banco LOCAL: golf_db_dev (dados falsos)"
  # Multi-clube no mesmo Mac: o Chrome resolve *.localhost sozinho.
  #   http://localhost:3000          -> clube 1 (Birdify)
  #   http://clube2.localhost:3000   -> clube 2 (domínio clube2.localhost no golf_db_dev)
  #   http://admin.localhost:3000    -> Super Admin
  export FRONTEND_URLS="http://localhost:3000,http://admin.localhost:3000,http://clube2.localhost:3000"
fi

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
