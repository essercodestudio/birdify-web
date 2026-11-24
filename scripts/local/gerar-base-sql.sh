#!/bin/bash
# Gera backend/db/base.sql = ESTRUTURA (sem dados) do banco LOCAL de origem.
# O banco de origem é o golf_db local (cópia de produção), então a estrutura é a real.
# Rodar de novo só quando quiser "atualizar a foto" da estrutura; depois disso,
# atualize a linha ULTIMA_MIGRATION no topo do arquivo gerado (o script faz isso
# automaticamente com a migration mais recente da pasta).
#
# Uso: ./scripts/local/gerar-base-sql.sh [banco_origem]   (padrão: DB_NAME do .env)
set -e
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
BIN="$HOME/mysql-local/server/bin"
ENV_FILE="$ROOT/backend/.env"
val() { tr -d '\r' < "$ENV_FILE" | grep "^$1=" | head -1 | cut -d= -f2-; }
HOST="$(val DB_HOST)"; PORT="$(val DB_PORT)"; USER_="$(val DB_USER)"
SRC="${1:-$(val DB_NAME)}"
export MYSQL_PWD="$(val DB_PASSWORD)"

if [ "$HOST" != "127.0.0.1" ] && [ "$HOST" != "localhost" ]; then
  echo "Recusado: DB_HOST=$HOST não é local."; exit 1
fi

OUT="$ROOT/backend/db/base.sql"
mkdir -p "$(dirname "$OUT")"
LAST="$(ls "$ROOT/backend/migrations" | grep -E '^[0-9]{4}_[0-9]{2}_[0-9]{2}_.*\.sql$' | sort | tail -1)"

{
  echo "-- Estrutura do banco Birdify (sem dados), gerada de '$SRC' LOCAL em $(date +%F)."
  echo "-- Gerado por scripts/local/gerar-base-sql.sh. Não editar à mão."
  echo "-- Já inclui todas as migrations até a linha abaixo; scripts/local/novo-banco.sh"
  echo "-- aplica por cima só as migrations com nome MAIOR que esta."
  echo "-- ULTIMA_MIGRATION: $LAST"
  echo ""
  "$BIN/mysqldump" -h127.0.0.1 -P"${PORT:-3307}" -u"$USER_" \
    --no-data --routines --triggers --skip-comments --skip-dump-date "$SRC" \
    | sed -E 's/ AUTO_INCREMENT=[0-9]+//'
} > "$OUT"

echo "OK: $OUT ($(grep -c 'CREATE TABLE' "$OUT") tabelas, ULTIMA_MIGRATION=$LAST)"
