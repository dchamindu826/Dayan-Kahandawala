#!/usr/bin/env bash
# Daily database backup with rotation, a check that the file can be read back,
# and an optional copy to another place (another server or cloud storage).
#
#   ops/backup.sh                      # uses DATABASE_URL from the environment or ./.env
#
# Settings (environment):
#   BACKUP_DIR       where backups are kept      (default /var/backups/dayan)
#   KEEP_DAILY       daily copies to keep        (default 14)
#   KEEP_WEEKLY      Sunday copies to keep       (default 8)
#   KEEP_MONTHLY     1st-of-month copies to keep (default 12)
#   BACKUP_PASSPHRASE_FILE  if set, the off-site copy is encrypted with gpg using this file
#   BACKUP_RCLONE    if set, e.g. "gdrive:dayan-backups", copies there with rclone
#   BACKUP_SCP       if set, e.g. "backup@10.0.0.5:/srv/dayan", copies there with scp
set -euo pipefail
umask 077

cd "$(dirname "$0")/.."
if [[ -z "${DATABASE_URL:-}" && -f .env ]]; then
  DATABASE_URL="$(grep -E '^DATABASE_URL=' .env | head -1 | cut -d= -f2-)"
fi
: "${DATABASE_URL:?DATABASE_URL is not set}"
BACKUP_DIR="${BACKUP_DIR:-/var/backups/dayan}"
KEEP_DAILY="${KEEP_DAILY:-14}"; KEEP_WEEKLY="${KEEP_WEEKLY:-8}"; KEEP_MONTHLY="${KEEP_MONTHLY:-12}"

mkdir -p "$BACKUP_DIR"/{daily,weekly,monthly}
stamp="$(TZ=Asia/Colombo date +%Y-%m-%d_%H%M)"
tmp="$BACKUP_DIR/.in-progress.dump"
file="$BACKUP_DIR/daily/dayan_$stamp.dump"

log() { echo "[$(TZ=Asia/Colombo date '+%F %T')] $*"; }
fail() { log "BACKUP FAILED: $*"; echo "$(date -u +%FT%TZ) $*" > "$BACKUP_DIR/last-failure"; exit 1; }

log "Dumping database…"
pg_dump --format=custom --compress=6 --no-owner --no-privileges --dbname="$DATABASE_URL" --file="$tmp" || fail "pg_dump error"

# A backup that cannot be read back is not a backup
tables=$(pg_restore --list "$tmp" | grep -c " TABLE DATA " || true)
[[ "$tables" -ge 10 ]] || fail "dump looks incomplete ($tables tables)"
mv "$tmp" "$file"
size=$(du -h "$file" | cut -f1)
log "Saved $file ($size, $tables tables)"

dow=$(TZ=Asia/Colombo date +%u); dom=$(TZ=Asia/Colombo date +%d)
if [[ "$dow" == 7 ]]; then cp "$file" "$BACKUP_DIR/weekly/"; fi
if [[ "$dom" == 01 ]]; then cp "$file" "$BACKUP_DIR/monthly/"; fi

# Keep the newest N in a folder (an empty folder is fine)
prune() {
  local old
  old=$(find "$1" -maxdepth 1 -name '*.dump' -printf '%T@ %p\n' | sort -rn | tail -n +"$(( $2 + 1 ))" | cut -d' ' -f2-)
  if [[ -n "$old" ]]; then echo "$old" | xargs -r rm -f; fi
}
prune "$BACKUP_DIR/daily" "$KEEP_DAILY"; prune "$BACKUP_DIR/weekly" "$KEEP_WEEKLY"; prune "$BACKUP_DIR/monthly" "$KEEP_MONTHLY"

# Off-site copy (a backup on the same disk does not survive a dead server)
if [[ -n "${BACKUP_RCLONE:-}${BACKUP_SCP:-}" ]]; then
  send="$file"
  if [[ -n "${BACKUP_PASSPHRASE_FILE:-}" ]]; then
    send="$file.gpg"
    gpg --batch --yes --pinentry-mode loopback --passphrase-file "$BACKUP_PASSPHRASE_FILE" --symmetric --cipher-algo AES256 -o "$send" "$file" || fail "encryption error"
  fi
  if [[ -n "${BACKUP_RCLONE:-}" ]]; then rclone copy "$send" "$BACKUP_RCLONE" || fail "rclone copy error"; fi
  if [[ -n "${BACKUP_SCP:-}" ]]; then scp -q -o BatchMode=yes "$send" "$BACKUP_SCP/" || fail "scp copy error"; fi
  if [[ "$send" != "$file" ]]; then rm -f "$send"; fi
  log "Copied off-site"
fi

echo "$(date -u +%FT%TZ) $file $size" > "$BACKUP_DIR/last-success"
rm -f "$BACKUP_DIR/last-failure"
log "Done"
