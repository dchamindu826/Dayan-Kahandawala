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
src/app/pos, /classes     installable app shells (manifest + service worker)
public/sw.js              offline cache
scripts/create-admin.ts   first super admin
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

1. **Now:** both apps install from the browser ("Install app" / "Add to Home screen"),
   pages open offline after one online visit, and the sidebar shows online/offline.
2. **Phase 3/4:** each counter action (issue, return, attendance scan, fee receipt) is saved
   first to IndexedDB on the device with a UUID, then pushed to `POST /api/sync` in order.
   The server applies it once (same UUID = same record), and other devices get the change
   through a live stream (`/api/live`, Server-Sent Events). QR codes are read from USB
   scanners as keyboard input, receipts print on 80 mm thermal printers.
   Conflicts (e.g. one costume issued on two offline devices) are flagged for a manager.

## Production server (later)

- Ubuntu + Node 20 + PostgreSQL 16 + Nginx, app run with `npm run build && npm start` under PM2/systemd.
- DNS: `A` records for `dayankahandawaladance.com`, `pos.`, `class.`, `admin.` → server IP.
- One Nginx site for all four hosts → `localhost:3000`, with `proxy_set_header Host $host;`
  and `X-Forwarded-For`; SSL from Let's Encrypt (`certbot --nginx -d … -d pos.… -d class.… -d admin.…`).
- `.env` on the server: `NEXT_PUBLIC_ROOT_DOMAIN=dayankahandawaladance.com`, `COOKIE_DOMAIN=.dayankahandawaladance.com`,
  then rebuild (the `NEXT_PUBLIC_` value is baked in at build time).
- Daily `pg_dump` backup off the server.

## Phases

1. ✅ Sign-in, roles, branches, users, audit, app shells, install support
2. ✅ Admin: income (POS and class fees will feed it automatically), expenses, reports by period/branch, CSV export
3. POS: stock in with photos & QR labels, punch out/in, deposits & damages, customers by NIC, loyalty, offline sync
4. Classes: time table, QR class cards, student portal, attendance, fees + 80 mm receipts, salaries, Dialog eSMS
5. Hardening: backups, monitoring, load test
6. Go live on the new server
