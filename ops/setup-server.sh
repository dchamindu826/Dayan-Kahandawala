#!/usr/bin/env bash
# One-time setup of a fresh Ubuntu 22.04 / 24.04 server (x86 or ARM, e.g. Oracle Always Free).
# Installs Node, PostgreSQL, Nginx and HTTPS, builds the app, and starts it with
# the four addresses:  DOMAIN/login · pos.DOMAIN · class.DOMAIN · admin.DOMAIN
#
#   curl -fsSL https://raw.githubusercontent.com/<you>/<repo>/main/ops/setup-server.sh -o setup.sh
#   sudo DOMAIN=dayan.duckdns.org EMAIL=you@gmail.com REPO_URL=https://github.com/<you>/<repo>.git bash setup.sh
#
# Safe to run again (it skips what is already done). The same script is used for the
# temporary free server and for the final VPS — see ops/MIGRATE.md.
set -euo pipefail

: "${DOMAIN:?Set DOMAIN, e.g. DOMAIN=dayan.duckdns.org}"
: "${EMAIL:?Set EMAIL (for the free HTTPS certificate notices)}"
REPO_URL="${REPO_URL:-https://github.com/dchamindu826/Gayan-Kahandawala.git}"
BRANCH="${BRANCH:-main}"
APP_DIR=/opt/dayan
BACKUP_DIR=/var/backups/dayan
HOSTS=("$DOMAIN" "pos.$DOMAIN" "class.$DOMAIN" "admin.$DOMAIN")

[[ $EUID -eq 0 ]] || { echo "Run with sudo"; exit 1; }
step() { echo -e "\n\033[1;35m▶ $*\033[0m"; }
export DEBIAN_FRONTEND=noninteractive

step "System packages"
apt-get update -qq
apt-get install -y -qq curl git ca-certificates gnupg nginx postgresql postgresql-contrib certbot python3-certbot-nginx >/dev/null
if ! command -v node >/dev/null || [[ "$(node -v | cut -d. -f1 | tr -d v)" -lt 22 ]]; then
  curl -fsSL https://deb.nodesource.com/setup_22.x | bash - >/dev/null
  apt-get install -y -qq nodejs >/dev/null
fi
echo "Node $(node -v), $(psql --version | head -1)"

step "Swap (small servers need it to build)"
if [[ $(free -m | awk '/Mem:/ {print $2}') -lt 3000 && ! -f /swapfile ]]; then
  fallocate -l 2G /swapfile && chmod 600 /swapfile && mkswap /swapfile >/dev/null && swapon /swapfile
  echo '/swapfile none swap sw 0 0' >> /etc/fstab
  echo "Added 2 GB swap"
else
  echo "Not needed"
fi

step "App user and code"
id dayan >/dev/null 2>&1 || useradd --system --create-home --home-dir /home/dayan --shell /usr/sbin/nologin dayan
if [[ ! -d "$APP_DIR/.git" ]]; then
  git clone --branch "$BRANCH" "$REPO_URL" "$APP_DIR"
else
  git -C "$APP_DIR" pull --ff-only
fi
mkdir -p "$BACKUP_DIR"
chown -R dayan:dayan "$APP_DIR" "$BACKUP_DIR"

step "Database"
if [[ ! -f "$APP_DIR/.env" ]]; then
  DB_PASS="$(openssl rand -hex 24)"
  sudo -u postgres psql -qc "do \$\$ begin if not exists (select from pg_roles where rolname='dayan') then create role dayan login password '$DB_PASS'; else alter role dayan password '$DB_PASS'; end if; end \$\$;"
  sudo -u postgres psql -tAc "select 1 from pg_database where datname='dayan'" | grep -q 1 || sudo -u postgres createdb -O dayan dayan
  cat > "$APP_DIR/.env" <<EOF
DATABASE_URL=postgres://dayan:$DB_PASS@localhost:5432/dayan
NEXT_PUBLIC_ROOT_DOMAIN=$DOMAIN
NEXT_PUBLIC_PROTOCOL=https
COOKIE_DOMAIN=.$DOMAIN
HEALTH_TOKEN=$(openssl rand -hex 20)
BACKUP_DIR=$BACKUP_DIR
DB_POOL_MAX=10
# Parent SMS — fill in, then: sudo systemctl restart dayan-app
DIALOG_ESMS_API_KEY=
DIALOG_ESMS_MASK=
EOF
  chown dayan:dayan "$APP_DIR/.env"; chmod 600 "$APP_DIR/.env"
  echo "Created database and .env"
else
  # Keep the domain in .env in step with this run (used when moving to the real domain)
  sed -i -E "s#^NEXT_PUBLIC_ROOT_DOMAIN=.*#NEXT_PUBLIC_ROOT_DOMAIN=$DOMAIN#; s#^COOKIE_DOMAIN=.*#COOKIE_DOMAIN=.$DOMAIN#" "$APP_DIR/.env"
  echo ".env already there (domain set to $DOMAIN)"
fi

step "Build (a few minutes)"
cd "$APP_DIR"
sudo -u dayan -H npm ci --no-audit --no-fund
sudo -u dayan -H npm run build
sudo -u dayan -H bash -c 'set -a; . ./.env; set +a; npx drizzle-kit migrate'

step "Services"
cp ops/systemd/dayan-app.service ops/systemd/dayan-backup.service ops/systemd/dayan-backup.timer /etc/systemd/system/
systemctl daemon-reload
systemctl enable --now dayan-app >/dev/null
systemctl restart dayan-app
systemctl enable --now dayan-backup.timer >/dev/null
for _ in $(seq 30); do curl -sf http://127.0.0.1:3000/api/health >/dev/null && break; sleep 1; done
curl -sf http://127.0.0.1:3000/api/health >/dev/null && echo "App is running" || { echo "App did not start: journalctl -u dayan-app -n 50"; exit 1; }

step "Nginx"
cat > /etc/nginx/sites-available/dayan <<EOF
# Dayan Kahandawala — login on the main name, one subdomain per system
server {
    listen 80;
    listen [::]:80;
    server_name ${HOSTS[*]};
    client_max_body_size 5m;

    # Live updates (Server-Sent Events): no buffering, long timeout
    location ~ ^/api/(pos|classes)/live\$ {
        proxy_pass http://127.0.0.1:3000;
        proxy_http_version 1.1;
        proxy_set_header Host \$host;
        proxy_set_header X-Forwarded-Host \$host;
        proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto \$scheme;
        proxy_set_header Connection "";
        proxy_buffering off;
        proxy_cache off;
        proxy_read_timeout 1h;
    }

    location / {
        proxy_pass http://127.0.0.1:3000;
        proxy_http_version 1.1;
        proxy_set_header Host \$host;
        proxy_set_header X-Forwarded-Host \$host;
        proxy_set_header X-Real-IP \$remote_addr;
        proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto \$scheme;
        proxy_read_timeout 60s;
    }

    gzip on;
    gzip_types text/css application/javascript application/json image/svg+xml;
}
EOF
ln -sf /etc/nginx/sites-available/dayan /etc/nginx/sites-enabled/dayan
rm -f /etc/nginx/sites-enabled/default
nginx -t && systemctl reload nginx

step "Firewall (ports 80 and 443)"
# Oracle Ubuntu images block everything but SSH in iptables; open the web ports
if iptables -S INPUT 2>/dev/null | grep -q "REJECT"; then
  for p in 80 443; do
    iptables -C INPUT -p tcp --dport $p -j ACCEPT 2>/dev/null || iptables -I INPUT 1 -p tcp -m state --state NEW --dport $p -j ACCEPT
  done
  command -v netfilter-persistent >/dev/null && netfilter-persistent save >/dev/null
  echo "Opened 80/443 in iptables"
fi
if command -v ufw >/dev/null && ufw status | grep -q active; then ufw allow 'Nginx Full' >/dev/null; echo "Opened Nginx in ufw"; fi

step "HTTPS certificates"
args=(); for h in "${HOSTS[@]}"; do args+=(-d "$h"); done
if certbot --nginx --non-interactive --agree-tos --redirect -m "$EMAIL" --cert-name dayan --expand "${args[@]}"; then
  echo "HTTPS is on"
else
  echo "Could not get certificates yet. Check that all 4 names point to this server's IP and that"
  echo "ports 80/443 are open in the cloud firewall, then run this script again."
fi

step "First admin"
users=$(sudo -u postgres psql -d dayan -tAc "select count(*) from users" 2>/dev/null || echo 0)
if [[ "$users" == "0" ]]; then
  echo "Create the super admin (you sign in with this mobile number):"
  sudo -u dayan -H bash -c 'cd /opt/dayan && npx tsx --env-file=.env scripts/create-admin.ts' </dev/tty
else
  echo "Users already exist"
fi

echo -e "\n\033[1;32m✓ Done\033[0m
  Sign in:   https://$DOMAIN/login
  POS:       https://pos.$DOMAIN
  Classes:   https://class.$DOMAIN
  Admin:     https://admin.$DOMAIN
  Health:    https://$DOMAIN/api/health?token=$(grep ^HEALTH_TOKEN= $APP_DIR/.env | cut -d= -f2)
  Updates:   sudo bash $APP_DIR/ops/deploy.sh
  Backups:   nightly in $BACKUP_DIR (add an off-site copy: see README)"
