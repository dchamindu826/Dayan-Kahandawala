/**
 * Load test: many counters and class desks working at once.
 *
 *   node --env-file=.env scripts/loadtest.mjs http://localhost:3000 [devices=40] [seconds=60]
 *
 * Use a COPY of the database (it writes test attendance and customer records).
 * Each device keeps a live-update connection open, pulls changes every 2 s and
 * sends a change every 5 s; some also load a full page. Prints response times.
 */
import { createHash, randomBytes, randomUUID } from "node:crypto";
import pg from "pg";

const [base = "http://localhost:3000", nArg = "40", sArg = "60"] = process.argv.slice(2);
const DEVICES = Number(nArg);
const SECONDS = Number(sArg);
const db = new pg.Client({ connectionString: process.env.DATABASE_URL });
await db.connect();

// A temporary session for the super admin (removed at the end)
const token = randomBytes(32).toString("base64url");
const { rows: [admin] } = await db.query(`select u.id from users u join roles r on r.id = u.role_id where r.is_super_admin and u.active limit 1`);
await db.query(`insert into sessions (id, user_id, expires_at, user_agent) values ($1, $2, now() + interval '1 hour', 'loadtest')`, [createHash("sha256").update(token).digest("hex"), admin.id]);
const { rows: pairs } = await db.query(`select e.student_id, e.class_id from enrolments e where e.active limit 50`);
const cookie = `dk_session=${token}`;
const headers = { cookie, origin: base, "content-type": "application/json" };

const stats = new Map();
const rec = (name, ms, ok) => {
  const s = stats.get(name) ?? { t: [], err: 0 };
  s.t.push(ms);
  if (!ok) s.err++;
  stats.set(name, s);
};
async function call(name, path, init = {}) {
  const t = performance.now();
  try {
    const r = await fetch(base + path, { ...init, headers: { ...headers, ...(init.headers ?? {}) } });
    const body = await r.text();
    rec(name, performance.now() - t, r.ok);
    return r.ok ? body : null;
  } catch {
    rec(name, performance.now() - t, false);
    return null;
  }
}

const stopAt = Date.now() + SECONDS * 1000;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let liveEvents = 0;

async function device(i) {
  const pos = i % 2 === 0;
  const kind = pos ? "pos" : "classes";
  const deviceId = `load-${i}`;
  // live connection
  const ctrl = new AbortController();
  fetch(`${base}/api/${kind}/live`, { headers: { cookie }, signal: ctrl.signal })
    .then(async (r) => {
      for await (const chunk of r.body) if (String(Buffer.from(chunk)).includes("event: changed")) liveEvents++;
    })
    .catch(() => {});
  let cursor = null;
  let n = 0;
  await sleep(Math.random() * 2000);
  while (Date.now() < stopAt) {
    const body = await call(`${kind} pull${cursor ? "" : " (full)"}`, `/api/${kind}/pull${cursor ? `?since=${encodeURIComponent(cursor)}` : ""}`);
    if (body) cursor = JSON.parse(body).serverTime;
    if (n % 3 === 0) {
      const op = pos
        ? { id: randomUUID(), deviceId, madeAt: new Date().toISOString(), type: "customer.save", payload: { nic: `${String(900000000 + i).slice(0, 9)}V`, name: `Load Test ${i}`, phone: null } }
        : (() => {
            const p = pairs[(i + n) % Math.max(1, pairs.length)];
            return p && { id: randomUUID(), deviceId, madeAt: new Date().toISOString(), type: "attendance.mark", payload: { id: randomUUID(), studentId: p.student_id, classId: p.class_id, date: new Date().toISOString().slice(0, 10), at: new Date().toISOString() } };
          })();
      if (op) await call(`${kind} push`, `/api/${kind}/push`, { method: "POST", body: JSON.stringify({ ops: [op] }) });
    }
    if (n % 10 === 5) await call("page load", pos ? "/pos" : "/classes");
    n++;
    await sleep(2000);
  }
  ctrl.abort();
}

console.log(`${DEVICES} devices for ${SECONDS}s against ${base}…`);
const t0 = Date.now();
await Promise.all(Array.from({ length: DEVICES }, (_, i) => device(i)));
await db.query(`delete from sessions where user_agent = 'loadtest'`);
await db.query(`delete from customers where name like 'Load Test %'`);
await db.end();

const pct = (a, p) => a[Math.min(a.length - 1, Math.floor((a.length * p) / 100))];
console.log(`\nRequest                       count   p50 ms   p95 ms   p99 ms   errors`);
for (const [name, s] of [...stats].sort()) {
  const t = s.t.sort((a, b) => a - b);
  console.log(`${name.padEnd(28)} ${String(t.length).padStart(6)} ${pct(t, 50).toFixed(0).padStart(8)} ${pct(t, 95).toFixed(0).padStart(8)} ${pct(t, 99).toFixed(0).padStart(8)} ${String(s.err).padStart(8)}`);
}
const total = [...stats.values()].reduce((a, s) => a + s.t.length, 0);
console.log(`\n${total} requests in ${((Date.now() - t0) / 1000).toFixed(0)}s · ${liveEvents} live updates delivered`);
