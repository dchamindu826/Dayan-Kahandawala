# Dayan Kahandawala — Costume POS, Class dashboard & Admin

One Next.js app, one database, one sign-in for three systems:

| System | Production URL | Local URL |
|---|---|---|
| Sign in | `https://dayankahandawaladance.com/login` | `http://localhost:3000/login` |
| Admin panel | `https://admin.dayankahandawaladance.com` | `/admin` |
| Costume POS (installable, offline) | `https://pos.dayankahandawaladance.com` | `/pos` |
| Class dashboard (installable, offline) | `https://class.dayankahandawaladance.com` | `/classes` |

Users sign in with **mobile number + password**. After sign-in they go straight to the only
system their role allows, or to a picker if they have more than one.

## Run locally

```bash
cp .env.example .env            # set DATABASE_URL
docker compose up -d            # or use your own PostgreSQL 16
npm install
npm run db:migrate              # create tables
npm run create-admin            # default roles + your super admin (asks in the terminal)
npm run dev                     # http://localhost:3000/login
```

There is no demo data. Add branches and users from the Admin panel.

## How sign-in works

- `users.phone` is stored as `07XXXXXXXX`; `+94 77…`, `077 …` etc. are all accepted.
- Passwords: bcrypt (cost 12). New users and password resets get a one-time password,
  shown once to the admin; the user must pick their own on first sign-in.
- Sessions: random token in an `httpOnly` cookie, only its SHA-256 is stored in `sessions`.
  In production `COOKIE_DOMAIN=.dayankahandawaladance.com` shares it across all subdomains.
- 5 wrong tries per number (or 20 per IP) in 15 minutes locks sign-in for that window.
- Every sign-in, failure and admin change is written to `audit_log`.
- Roles are lists of permission keys (`src/lib/permissions.ts`). The middleware only checks
  that a cookie exists; every layout, page and server action checks the role again.

## Folder map

```
src/db/schema.ts          tables (UUID keys, so offline devices can create records)
src/lib/auth.ts           sessions, requireUser(), rate limit, audit
src/lib/permissions.ts    systems, permission keys, default roles
src/lib/urls.ts           subdomain vs local paths
src/middleware.ts         pos./class./admin. subdomain routing
src/app/login             sign-in page (animated Kandyan dancer)
src/app/admin             users, roles, branches, audit, income, expenses, reports
src/lib/ledger.ts         money totals + recordIncome() used by POS / Classes
src/lib/money.ts          Rs. formatting, Sri Lanka date periods
src/lib/pos/rules.ts      NIC, discounts, loyalty points, settlement (shared device/server)
src/lib/pos/server.ts     pull / push / live for the counters
src/lib/pos/client/       offline store on the device
src/components/pos/       counter screens, scanner hook, 80 mm bill
src/app/pos/stock         stock hub, stock in, labels
src/lib/classes/          class rules, sync, SMS queue, reports
src/components/classes/   portal, overview, class card, fee receipt
src/lib/live.ts           LISTEN/NOTIFY live updates for POS and Classes
src/app/pos, /classes     installable app shells (manifest + service worker)
public/sw.js              offline cache
scripts/create-admin.ts   first super admin
scripts/seed-demo.ts      demo data and demo sign-ins (empty demo database only)
drizzle/                  SQL migrations
```

## Money (Admin)

- Amounts are stored as whole cents (`amount_cents`), dates as Sri Lanka business dates.
- Nothing is deleted: a wrong entry is **voided** with a reason, stays visible crossed out,
  and is left out of every total. Income from the POS / Class dashboard is cancelled there, not in Admin.
- POS and Classes call `recordIncome()` with a `refType` + `refId` (bill or receipt id), so a
  sale synced twice from an offline device is only counted once.
- Users linked to branches only see and add figures for those branches.
- Reports: period presets or custom dates, branch filter, comparison with the period before,
  income vs expenses chart (with a table view), CSV download that opens in Excel.

## Offline and sync plan (POS & Classes)

Both apps install from the browser ("Install app" / "Add to Home screen").

**POS (done):**
- The counter keeps its own copy of stock, customers and bills in IndexedDB
  (`src/lib/pos/client/store.ts`). Punch out, Punch in, deposit settlement and customer edits
  work with no internet; each one goes into an **outbox** with its own UUID.
- When online, the outbox is sent in order to `POST /api/pos/push`. The server applies each
  change once (`sync_ops` table), so a resend never doubles a bill.
- `GET /api/pos/pull?since=` returns only what changed. `GET /api/pos/live` (Server-Sent
  Events, fed by PostgreSQL `LISTEN/NOTIFY`) tells every open counter to pull straight away.
- The service worker keeps the counter screens and their scripts, so they open offline.
- If the same piece was issued on two offline counters, the second bill is still saved but
  flagged (`rentals.sync_issue`) and shown on that counter.
- Stock hub and Loyalty settings need the internet (back-office work).
- USB QR scanners work as keyboards: scanning works even when no box is selected.
- Bills and QR labels print on 80 mm thermal printers (browser print, 80 mm page).
- **Selling** (`/pos/sell`, works offline): a piece from the rent stock (it becomes `sold` and
  leaves the stock), a sale-only product (counted by quantity, managed in Stock hub → Sale
  products), or anything else typed in. A cancelled sale (Sales history, needs `pos.stock`)
  puts pieces and products back and voids the income.
- **Damage on return:** any amount with a note (the note is required when there is a charge);
  quick amounts and "Full value"; a warning when the amount is more than the piece is worth.

**Made to order (`/pos/orders`, online):** when stock is short the studio makes the costume,
then rents or sells it. Steps: Ordered → Being made → Ready → With the customer → (rent: Returned)
→ Closed, or Cancelled before hand-over. Advance and balance payments are income (`pos_order`);
a rent order's deposit is held, released on return, and any damage is charged as income
(`pos_damage`); a refund on cancel is negative income.

**Classes (done):** the Student portal and Overview use the same pattern
(`src/lib/classes/client/store.ts`, `/api/classes/pull|push|live`). Attendance scans and
fee receipts work offline; one attendance per student, class and day; a month paid twice
from two offline desks is saved and flagged. Office screens (time table, students,
attendance sheets, reports, salaries, SMS settings) need the internet.

## Parent SMS (Dialog eSMS)

- Set on the server only: `DIALOG_ESMS_API_KEY` (the esmsqk key) and `DIALOG_ESMS_MASK`
  (your registered sender name, exact capitals). Without them messages are logged as "Not sent".
- Request: `GET https://e-sms.dialog.lk/api/v1/message-via-url/create/url-campaign?esmsqk=…&list=947XXXXXXXX&source_address=MASK&message=…`.
  The answer is a code in the body: `1` = accepted; 2001/2011 are retried; others fail with a reason.
- Messages are queued in `sms_messages` (one per event, never twice) and sent in the background,
  retried every minute up to 5 times. Templates, on/off switches, test SMS, balance and the
  log are in Class dashboard → SMS & settings.
- "Did not attend" SMS: by hand from the attendance sheet, or automatically 15 minutes after
  each class when that switch is on.
- Teacher salaries: fees collected − each class's institute cut %. "Mark paid" also records an
  Admin expense (category "Teacher payments").

## Security

- Security headers on every page: Content-Security-Policy (own scripts/images/connections only),
  no framing, nosniff, strict referrer, HSTS on the live domain, `noindex` (private system).
- API writes are refused unless they come from our own pages (Origin check in `src/middleware.ts`);
  server actions have Next.js's own check.
- Changing your password signs out your other devices; an admin reset signs out all of them.
  Sessions last 30 days. Expired sessions and old login attempts are cleaned up hourly
  (`src/lib/jobs.ts`, started from `src/instrumentation.ts`).
- `npm audit` is clean (Next's bundled PostCSS is pinned to the fixed version in `overrides`).
- A user tied to some branches can only issue, return, settle or sell for those branches, and
  only see their branches' orders and sales history.
- Sync uploads are capped at 2 MB per send and photos at 1.5 MB; every sale line needs a price
  above zero (checked on the server, not only on the screen). Every sale, cancel, order step and
  payment is in the audit trail.
- Forms keep what was typed when the server refuses it (`src/lib/keep-form.ts`).

## Backups

- `ops/backup.sh`: `pg_dump` (custom format), checks the file reads back, keeps 14 daily,
  8 weekly and 12 monthly copies, optional encrypted off-site copy (rclone or scp), and writes
  `last-success` / `last-failure` for the health check.
- `ops/restore.sh FILE [DATABASE_URL]`: restores (asks you to type RESTORE). Tested: a backup restored
  into an empty database matched the live one in every table, including from an encrypted copy.
- Nightly at 2:30 AM: `ops/systemd/dayan-backup.{service,timer}`.

## Monitoring

- `/api/health` → `{"ok":true}` when the database answers (public).
- `/api/health?token=HEALTH_TOKEN` → full report (database, parent SMS queue, device sync,
  backup age, server memory) and **HTTP 503 when something needs attention** — point an uptime
  monitor (e.g. UptimeRobot) at it. Super admins see the same report on the Admin overview.

## Tests

```bash
npm run build
E2E_DATABASE_URL=postgres://dayan:pw@localhost:5432/dayan_e2e npm run test:e2e   # WIPES that database
```
151 browser checks across sign-in, Admin money, Stock hub, POS counters (two devices, offline,
conflicts, damage), Classes (portal offline, SMS through a stand-in gateway, salaries), and
sales and made-to-order (offline sale, cancel, rent order with deposit and damage, refunds). Needs Python
Playwright (`pip install playwright && playwright install chromium`).

Load test (use a copy of the database): `npm run loadtest -- http://localhost:3000 40 60`.
Measured on a 2-core machine: 40 devices — syncs p95 49–113 ms, 0 errors;
120 devices — syncs p95 69–198 ms, page loads p95 286 ms, 0 errors, 9,595 live updates delivered.

## Putting it online

**One command on a fresh Ubuntu 22.04/24.04 server** (x86 or ARM, e.g. Oracle Always Free):
```bash
curl -fsSL https://raw.githubusercontent.com/dchamindu826/Gayan-Kahandawala/main/ops/setup-server.sh -o setup.sh
sudo DOMAIN=yourname.duckdns.org EMAIL=you@gmail.com bash setup.sh
```
It installs Node 22, PostgreSQL, Nginx and free HTTPS (Let's Encrypt), creates the database and
`.env` (random passwords), builds, starts the app (`dayan-app` service), turns on nightly backups,
opens ports 80/443, and asks for the first admin. Addresses: `DOMAIN/login`, `pos.DOMAIN`,
`class.DOMAIN`, `admin.DOMAIN`.

- Updates: `sudo bash /opt/dayan/ops/deploy.sh` (backs up first, then pulls, builds, migrates, restarts).
- Moving to the real VPS and `dayankahandawaladance.com`: `ops/MIGRATE.md`.
### Demo straight from GitHub (Codespaces, free, no card)
GitHub Pages cannot run this system (it only serves static files). A **Codespace** can run the
whole thing for a demo: on GitHub, **Code → Codespaces → Create codespace on main**. It installs
PostgreSQL, builds and starts the app (first time ~5 min). Then in its terminal run
`npm run create-admin` once, open the **PORTS** tab, right-click port 3000 → **Port visibility → Public**,
and share that address (`…-3000.app.github.dev/login`). It stops when idle (30 min by default)
and the free quota is about 60 hours a month, so it is for demos, not for the studio's daily use.

To show every screen with data, run `npm run seed-demo` once on the empty demo database. It adds
two branches, costumes and QR pieces, bills (returned, open and late), classes on every day,
students, attendance, fees and expenses, plus these sign-ins (the password is printed at the end;
set `DEMO_PASSWORD` to choose it):

| Mobile | Sees |
|---|---|
| 0770000000 | Everything (super admin) |
| 0770000001 | Costume POS only |
| 0770000002 | Class dashboard only |
| 0770000003 | Branch manager: POS, classes, income and expenses |

It refuses to run on a database that already has costumes, bills or students, and demo students
have SMS switched off. Never run it on the studio's live server.

### Free, no card: Render + Neon (for now)
1. **neon.com** → sign up (GitHub login) → new project, region Singapore → copy the
   connection string **without `-pooler`** in the host (the direct one; live updates need it).
2. **render.com** → sign up with GitHub → New → **Blueprint** → pick this repo (uses `render.yaml`).
   Fill in `DATABASE_URL` (from Neon) and `FIRST_ADMIN_NAME`, `FIRST_ADMIN_PHONE`, `FIRST_ADMIN_PASSWORD`.
3. Open `https://dayan-kahandawala.onrender.com/login`, sign in, set your own password,
   then delete the three `FIRST_ADMIN_*` settings in Render.

Everything is on one address: `/login`, `/pos`, `/classes`, `/admin` (subdomains come with the
real domain). Limits of the free plan: the server sleeps after 15 minutes without visitors and
takes about a minute to wake (counters keep working offline meanwhile and sync when it's up);
parent SMS waiting in the queue go out when it wakes; there are no nightly server backups —
run `DATABASE_URL=… ops/backup.sh` from a PC now and then (Neon also keeps a short restore history).

- Vercel and similar "serverless" hosts are not suitable: the live updates, SMS sending and
  background jobs need a server that keeps running.

## Phases

1. ✅ Sign-in, roles, branches, users, audit, app shells, install support
2. ✅ Admin: income (POS and class fees will feed it automatically), expenses, reports by period/branch, CSV export
3. ✅ POS: stock in with photos & QR labels, punch out/in, deposits & damages, customers by NIC, loyalty, offline sync, live updates
4. ✅ Classes: time table, QR class cards, offline student portal, attendance, fees + 80 mm receipts, reports, salaries, Dialog eSMS
5. ✅ Hardening: security headers, backups with tested restore, health monitoring, load test, one-command test suite
5b. ✅ Selling (rent-stock pieces, sale products, custom items), made-to-order jobs, damage with any amount
5d. ✅ Blank QR labels: print runs of labels (DK-000001…) on the 80 mm roll or A4 sheets of 24, stick them
    on the pieces, then Stock in → Scan stuck labels; a lost label is replaced from All pieces → New label.
5c. ✅ Public website at the main domain (from the academy's old landing page): video hero, directors,
    gallery, classes, a class finder that reads the live time table, and applications that arrive in
    Classes → Website enquiries. Sign-in is a glass card over the academy's stage video.
6. Go live: free server now (`ops/setup-server.sh`), real VPS + domain later (`ops/MIGRATE.md`)
