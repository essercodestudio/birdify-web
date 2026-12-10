#!/usr/bin/env bash
# scripts/local/puxar-backup.sh — baixa os backups automáticos da VPS pro Mac.
#
# Uso:  BIRDIFY_VPS=root@<IP-da-VPS> ./scripts/local/puxar-backup.sh
#       (ou coloque "export BIRDIFY_VPS=root@<IP>" no ~/.zshrc)
#
# Só baixa arquivos novos (não apaga nada no Mac). Guarde a pasta em um lugar
# com cópia (iCloud Drive, HD externo). Mantenha ao menos o último de cada mês.
set -euo pipefail
: "${BIRDIFY_VPS:?Defina BIRDIFY_VPS=root@<IP-da-VPS>}"
DEST="${BIRDIFY_BACKUP_DIR:-$HOME/Backups/birdify}"
mkdir -p "$DEST"
chmod 700 "$DEST"
rsync -av --ignore-existing "$BIRDIFY_VPS:/root/backups/auto/" "$DEST/"
echo
echo "Backups no Mac: $DEST"
ls -1t "$DEST" | head -4
