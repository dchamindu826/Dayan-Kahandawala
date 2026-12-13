#!/usr/bin/env bash
# Runs every browser test against a THROWAWAY database.
#
#   E2E_DATABASE_URL=postgres://dayan:pw@localhost:5432/dayan_e2e tests/e2e/run.sh
#
# The database named in E2E_DATABASE_URL is WIPED. It must not be the real one.
# Needs: psql, Python 3 with Playwright (pip install playwright && playwright install chromium),
# and a production build (npm run build). Uses ports 3300 (app) and 3999 (stand-in SMS gateway).
set -euo pipefail
cd "$(dirname "$0")/../.."
: "${E2E_DATABASE_URL:?Set E2E_DATABASE_URL to an empty test database}"
if [[ -f .env ]] && grep -q "^DATABASE_URL=${E2E_DATABASE_URL}\$" .env; then
  echo "E2E_DATABASE_URL is the same as the app's DATABASE_URL. Refusing to wipe it."; exit 1
fi
[[ -f .next/standalone/server.js ]] || { echo "Run npm run build first"; exit 1; }

export E2E_BASE="http://localhost:3300" E2E_SMS_LOG="$(mktemp)" E2E_SMS_PORT=3999
pids=()
cleanup() { for p in "${pids[@]}"; do kill "$p" 2>/dev/null || true; done; rm -f "$E2E_SMS_LOG"; }
trap cleanup EXIT

echo "• Fresh database"
psql "$E2E_DATABASE_URL" -qc "drop schema if exists public cascade; drop schema if exists drizzle cascade; create schema public;" >/dev/null
DATABASE_URL="$E2E_DATABASE_URL" npx drizzle-kit migrate >/dev/null
DATABASE_URL="$E2E_DATABASE_URL" ADMIN_NAME="Test Admin" ADMIN_PHONE=0771234567 ADMIN_PASSWORD=local-test-pw npx tsx scripts/create-admin.ts >/dev/null

echo "• Starting the app and a stand-in SMS gateway"
python3 -I tests/e2e/fake_sms_gateway.py & pids+=($!)
PORT=3300 NODE_ENV=production DATABASE_URL="$E2E_DATABASE_URL" COOKIE_DOMAIN= \
  DIALOG_ESMS_API_KEY=test-key DIALOG_ESMS_MASK=DAYAN DIALOG_ESMS_URL="http://127.0.0.1:${E2E_SMS_PORT}/api/v1/message-via-url" \
  node .next/standalone/server.js > /tmp/e2e-server.log 2>&1 & pids+=($!)
for _ in $(seq 30); do curl -sf "$E2E_BASE/api/health" >/dev/null && break; sleep 1; done

failed=0
for t in tests/e2e/test_*.py; do
  echo "• $(basename "$t")"
  if out=$(python3 -I "$t" 2>&1); then
    echo "$out" | grep -c '^PASS' | xargs -I{} echo "  {} checks passed"
  else
    failed=1
    echo "$out" | grep -E '^FAIL|Error|line [0-9]+, in' | sed 's/^/  /'
  fi
done
[[ $failed == 0 ]] && echo "ALL TESTS PASSED" || { echo "SOME TESTS FAILED (server log: /tmp/e2e-server.log)"; exit 1; }
