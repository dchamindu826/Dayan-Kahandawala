#!/usr/bin/env bash
# Restore a backup made by backup.sh.
#
#   ops/restore.sh /var/backups/dayan/daily/dayan_2026-12-13_0230.dump            # into DATABASE_URL
#   ops/restore.sh FILE postgres://user:pass@host/other_db                         # into another database
#   ops/restore.sh FILE.gpg …   (asks for the passphrase, or set BACKUP_PASSPHRASE_FILE)
#
# Replaces the tables in the target database. Stop the app first when restoring
# the live database. Type RESTORE to confirm (or pass --yes as the last argument).
set -euo pipefail
cd "$(dirname "$0")/.."
file="${1:?Give the backup file}"
target="${2:-}"
[[ "$target" == "--yes" ]] && target=""
if [[ -z "$target" ]]; then
  target="${DATABASE_URL:-$(grep -E '^DATABASE_URL=' .env 2>/dev/null | head -1 | cut -d= -f2-)}"
fi
: "${target:?No target database}"
[[ -f "$file" ]] || { echo "No such file: $file"; exit 1; }

if [[ "$file" == *.gpg ]]; then
  plain="$(mktemp)"; trap 'rm -f "$plain"' EXIT
  if [[ -n "${BACKUP_PASSPHRASE_FILE:-}" ]]; then
    gpg --batch --yes --pinentry-mode loopback --passphrase-file "$BACKUP_PASSPHRASE_FILE" -o "$plain" -d "$file"
  else
    gpg -o "$plain" -d "$file"
  fi
  file="$plain"
fi

host_db="$(echo "$target" | sed -E 's#^[a-z]+://([^:@/]+(:[^@/]*)?@)?##')"
echo "This will REPLACE the data in: $host_db"
if [[ "${*: -1}" != "--yes" ]]; then
  read -r -p "Type RESTORE to continue: " ok
  [[ "$ok" == "RESTORE" ]] || { echo "Cancelled."; exit 1; }
fi
pg_restore --clean --if-exists --no-owner --no-privileges --single-transaction --dbname="$target" "$file"
echo "Restored."
