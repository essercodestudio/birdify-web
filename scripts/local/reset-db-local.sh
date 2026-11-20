#!/bin/bash
# Recria o golf_db LOCAL a partir de um dump de produção e recria os usuários de teste.
# Uso: ./scripts/local/reset-db-local.sh ~/Downloads/golf_db_AAAA-MM-DD.sql
# Só mexe no MySQL local (127.0.0.1:3307). Antes, salva um backup do banco local atual.
set -e
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
DUMP="$1"
BIN="$HOME/mysql-local/server/bin"

[ -f "$DUMP" ] || { echo "Uso: $0 <arquivo.sql>"; exit 1; }

ENV_FILE="$ROOT/backend/.env"
val() { tr -d '\r' < "$ENV_FILE" | grep "^$1=" | head -1 | cut -d= -f2-; }
HOST="$(val DB_HOST)"; PORT="$(val DB_PORT)"; USER_="$(val DB_USER)"; DB="$(val DB_NAME)"
export MYSQL_PWD="$(val DB_PASSWORD)"

if [ "$HOST" != "127.0.0.1" ] && [ "$HOST" != "localhost" ]; then
  echo "Recusado: DB_HOST=$HOST não é local."; exit 1
fi

"$HOME/mysql-local/start.sh"
M="$BIN/mysql -h127.0.0.1 -P${PORT:-3307} -u$USER_"

BK="$HOME/mysql-local/backup_local_$(date +%Y%m%d_%H%M%S).sql"
echo "Backup do banco LOCAL atual -> $BK"
"$BIN/mysqldump" -h127.0.0.1 -P"${PORT:-3307}" -u"$USER_" --single-transaction --routines "$DB" > "$BK"

read -r -p "Apagar e recriar o banco LOCAL '$DB' com $(basename "$DUMP")? (s/N) " ok
[ "$ok" = "s" ] || { echo "Cancelado."; exit 0; }

$M -e "DROP DATABASE IF EXISTS \`$DB\`; CREATE DATABASE \`$DB\` CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;"
$M "$DB" < "$DUMP"
echo "Dump importado."

(cd "$ROOT/backend" && node scripts/seed-usuarios-teste.js)

echo ""
echo "Pronto. Se a sua branch tem migrations que ainda não estão em produção, aplique agora:"
echo "  $M $DB < backend/migrations/<arquivo>.sql"
