#!/usr/bin/env bash
# First start of the codespace: PostgreSQL, settings, build. (Runs once.)
set -euo pipefail
cd "$(dirname "$0")/.."
sudo apt-get update -qq
sudo apt-get install -y -qq postgresql >/dev/null
sudo service postgresql start
if [[ ! -f .env ]]; then
  pass="$(openssl rand -hex 16)"
  # "sudo -u postgres" asks for a password in Codespaces; going through root does not
  sudo runuser -u postgres -- psql -qc "create role dayan login password '$pass'" || true
  sudo runuser -u postgres -- createdb -O dayan dayan || true
  cat > .env <<ENV
DATABASE_URL=postgres://dayan:$pass@localhost:5432/dayan
NEXT_PUBLIC_ROOT_DOMAIN=
NEXT_PUBLIC_PROTOCOL=https
COOKIE_DOMAIN=
HEALTH_TOKEN=$(openssl rand -hex 16)
DIALOG_ESMS_API_KEY=
DIALOG_ESMS_MASK=
ENV
fi
npm ci --no-audit --no-fund
npm run build
set -a; . ./.env; set +a
npx drizzle-kit migrate
echo "Setup done. Next: run  npm run create-admin  (first time only)."
