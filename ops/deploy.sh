#!/usr/bin/env bash
# Update the server to the newest code on GitHub:  sudo bash /opt/dayan/ops/deploy.sh
# Takes a backup first, then pulls, builds, migrates and restarts (about a minute of downtime).
set -euo pipefail
cd /opt/dayan
[[ $EUID -eq 0 ]] || { echo "Run with sudo"; exit 1; }

echo "▶ Backup before updating"
sudo -u dayan -H env BACKUP_DIR=/var/backups/dayan ops/backup.sh

echo "▶ Pull"
sudo -u dayan -H git pull --ff-only
cp ops/systemd/dayan-app.service ops/systemd/dayan-backup.service ops/systemd/dayan-backup.timer /etc/systemd/system/
systemctl daemon-reload

echo "▶ Build"
sudo -u dayan -H npm ci --no-audit --no-fund
sudo -u dayan -H npm run build
sudo -u dayan -H bash -c 'set -a; . ./.env; set +a; npx drizzle-kit migrate'

echo "▶ Restart"
systemctl restart dayan-app
for _ in $(seq 30); do curl -sf http://127.0.0.1:3000/api/health >/dev/null && { echo "✓ Running $(git log --oneline -1)"; exit 0; }; sleep 1; done
echo "App did not come back: journalctl -u dayan-app -n 50"; exit 1
