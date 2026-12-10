#!/usr/bin/env bash
# infra/backup/birdify-backup.sh — backup diário do Birdify na VPS (2026-12-09).
#
# O que faz:
#   1. mysqldump do golf_db (compactado) com um usuário só de leitura
#      (credencial em /root/.birdify-backup.cnf, chmod 600 — nunca na linha
#      de comando nem no histórico).
#   2. tar.gz das imagens enviadas (backend/public/uploads).
#   3. Apaga backups com mais de KEEP_DAYS dias.
#
# Agendado em /etc/cron.d/birdify-backup (ver docs/SEGURANCA_DEPLOY_2026-12.md).
# Cópia FORA da VPS: scripts/local/puxar-backup.sh roda no Mac e baixa esta
# pasta — se a VPS sumir, o backup não some junto.
set -euo pipefail
umask 077

DEST="${BACKUP_DEST:-/root/backups/auto}"
CNF="${BACKUP_CNF:-/root/.birdify-backup.cnf}"
DB="${BACKUP_DB:-golf_db}"
UPLOADS_PARENT="/var/www/golf-scorer/backend/public"
KEEP_DAYS="${KEEP_DAYS:-14}"
STAMP="$(date +%F_%H%M)"

log() { echo "[$(date '+%F %T')] $*"; }

mkdir -p "$DEST"
[ -r "$CNF" ] || { log "ERRO: $CNF não existe — veja o roteiro de segurança."; exit 1; }

# 1. banco
SQL="$DEST/golf_db_$STAMP.sql.gz"
mysqldump --defaults-extra-file="$CNF" --single-transaction --quick --no-tablespaces --triggers "$DB" \
  | gzip -9 > "$SQL.tmp"
gzip -t "$SQL.tmp"
SIZE=$(stat -c %s "$SQL.tmp")
if [ "$SIZE" -lt 10240 ]; then
  log "ERRO: dump muito pequeno ($SIZE bytes) — mantendo os backups antigos."; rm -f "$SQL.tmp"; exit 1
fi
mv "$SQL.tmp" "$SQL"
log "banco ok: $SQL ($SIZE bytes)"

# 2. imagens
UPL="$DEST/uploads_$STAMP.tar.gz"
tar -czf "$UPL.tmp" -C "$UPLOADS_PARENT" uploads
mv "$UPL.tmp" "$UPL"
log "imagens ok: $UPL ($(stat -c %s "$UPL") bytes)"

# 3. limpeza (só depois de ter o backup novo garantido)
find "$DEST" -maxdepth 1 -type f \( -name 'golf_db_*.sql.gz' -o -name 'uploads_*.tar.gz' \) -mtime +"$KEEP_DAYS" -delete
log "fim. Backups guardados: $(ls -1 "$DEST" | wc -l) arquivos."
