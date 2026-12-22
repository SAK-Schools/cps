#!/usr/bin/env bash
# Back up the City Parents database (custom-format pg_dump) to BACKUP_DIR.
#   deploy/vm/backup.sh [label]      label: daily (default), pre-deploy, manual, ...
# Keeps the newest 14 backups (uploads live in the database, so each one is a full copy of them). Restore with:
#   docker compose -p city-parents -f deploy/vm/compose.yml --env-file .env.vm exec -T db \
#     pg_restore -U cps -d cityparents --clean --if-exists --no-owner --no-acl < FILE
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/../.."
label="${1:-daily}"
dir="${BACKUP_DIR:-/srv/projects/backups/city-parents}"
mkdir -p "$dir"
umask 077
file="$dir/cps-$(date +%Y%m%d-%H%M%S)-$label.dump"

docker compose -p city-parents -f deploy/vm/compose.yml --env-file .env.vm exec -T db \
  pg_dump -U cps -Fc cityparents > "$file.part"
[ -s "$file.part" ] || { rm -f "$file.part"; echo "Backup is empty; not kept." >&2; exit 1; }
mv "$file.part" "$file"
echo "Backup: $file ($(du -h "$file" | cut -f1))"

ls -1t "$dir"/cps-*.dump 2>/dev/null | tail -n +15 | xargs -r rm -f
