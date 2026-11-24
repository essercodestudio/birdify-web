#!/bin/bash
# Cria do ZERO o banco LOCAL de desenvolvimento (padrão: golf_db_dev), sem precisar
# de cópia de produção:
#   1. estrutura de backend/db/base.sql
#   2. migrations mais novas que a foto (se houver)
#   3. dados falsos (backend/scripts/seed-dev.js) + logins de teste
#
# Não toca no golf_db (cópia de produção) nem na VPS.
# Uso: ./scripts/local/novo-banco.sh [nome_do_banco]   (precisa terminar em _dev)
set -e
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
BIN="$HOME/mysql-local/server/bin"
ENV_FILE="$ROOT/backend/.env"
BASE="$ROOT/backend/db/base.sql"
val() { tr -d '\r' < "$ENV_FILE" | grep "^$1=" | head -1 | cut -d= -f2-; }
HOST="$(val DB_HOST)"; PORT="$(val DB_PORT)"; USER_="$(val DB_USER)"
DB="${1:-golf_db_dev}"
export MYSQL_PWD="$(val DB_PASSWORD)"

if [ "$HOST" != "127.0.0.1" ] && [ "$HOST" != "localhost" ]; then
  echo "Recusado: DB_HOST=$HOST não é local."; exit 1
fi
case "$DB" in *_dev) ;; *) echo "Recusado: o nome do banco precisa terminar em _dev (recebido: $DB)."; exit 1;; esac
[ -f "$BASE" ] || { echo "Falta $BASE. Rode antes: ./scripts/local/gerar-base-sql.sh"; exit 1; }

"$HOME/mysql-local/start.sh"
M="$BIN/mysql -h127.0.0.1 -P${PORT:-3307} -u$USER_"

if $M -N -e "SHOW DATABASES LIKE '$DB'" | grep -q .; then
  read -r -p "O banco LOCAL '$DB' já existe e será APAGADO e recriado. Continuar? (s/N) " ok
  [ "$ok" = "s" ] || { echo "Cancelado."; exit 0; }
fi

echo "1/3 Estrutura..."
$M -e "DROP DATABASE IF EXISTS \`$DB\`; CREATE DATABASE \`$DB\` CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;"
$M "$DB" < "$BASE"

echo "2/3 Migrations mais novas que a base..."
LAST="$(grep -m1 '^-- ULTIMA_MIGRATION:' "$BASE" | awk '{print $3}')"
N=0
for f in $(ls "$ROOT/backend/migrations" | grep -E '^[0-9]{4}_[0-9]{2}_[0-9]{2}_.*\.sql$' | sort); do
  if [[ "$f" > "$LAST" ]]; then
    echo "   aplicando $f"
    $M "$DB" < "$ROOT/backend/migrations/$f"
    N=$((N+1))
  fi
done
echo "   $N aplicada(s)."

echo "3/3 Dados falsos..."
(cd "$ROOT/backend" && DB_NAME="$DB" node scripts/seed-dev.js)

echo ""
echo "Pronto: banco LOCAL '$DB' criado do zero."
echo "Subir o app usando ele:  ./scripts/local/dev.sh --zero"
