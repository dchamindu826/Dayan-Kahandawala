#!/usr/bin/env bash
# Every start of the codespace: database, then the app on port 3000.
set -euo pipefail
cd "$(dirname "$0")/.."
sudo service postgresql start >/dev/null
set -a; . ./.env; set +a
npx drizzle-kit migrate >/dev/null
# Stop the previous server (Next.js renames its process to "next-server") and wait for the port
pkill -f ".next/standalone/server.js" 2>/dev/null || true
pkill -f "next-server" 2>/dev/null || true
for _ in $(seq 20); do curl -s -o /dev/null http://127.0.0.1:3000/ || break; sleep 0.5; done
PORT=3000 HOSTNAME=0.0.0.0 NODE_ENV=production nohup node .next/standalone/server.js > /tmp/dayan.log 2>&1 &
for _ in $(seq 30); do curl -sf http://127.0.0.1:3000/api/health >/dev/null && break; sleep 1; done
echo "App running on port 3000 (log: /tmp/dayan.log). Open the PORTS tab to get the address."
