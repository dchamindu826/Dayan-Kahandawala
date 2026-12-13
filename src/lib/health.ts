import "server-only";
import { readFile } from "node:fs/promises";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import { gatewayReady } from "@/lib/classes/sms";

export type Check = { name: string; ok: boolean; detail: string };
const started = Date.now();

async function backupAge(): Promise<Check | null> {
  const dir = process.env.BACKUP_DIR;
  if (!dir) return null;
  const fail = await readFile(`${dir}/last-failure`, "utf8").catch(() => null);
  const last = await readFile(`${dir}/last-success`, "utf8").catch(() => null);
  if (!last) return { name: "Backups", ok: false, detail: fail ? `Last backup failed: ${fail.trim().slice(21)}` : "No backup has run yet" };
  const hours = (Date.now() - Date.parse(last.split(" ")[0])) / 36e5;
  const ok = hours < 26 && !fail;
  return { name: "Backups", ok, detail: fail ? `Last backup failed: ${fail.trim().slice(21)}` : `Last backup ${hours < 1 ? "under an hour" : `${Math.round(hours)} h`} ago (${last.trim().split(" ")[2] ?? ""})` };
}

/** Everything an admin (or an uptime monitor with the token) needs to know. */
export async function healthReport() {
  const checks: Check[] = [];
  const t0 = performance.now();
  try {
    await db.execute(sql`select 1`);
    const ms = Math.round(performance.now() - t0);
    checks.push({ name: "Database", ok: ms < 500, detail: `Answering in ${ms} ms` });
  } catch {
    checks.push({ name: "Database", ok: false, detail: "Not reachable" });
    return { ok: false, checks, uptimeMin: Math.round((Date.now() - started) / 6e4) };
  }

  const [[sms], [sync]] = await Promise.all([
    db.execute<{ queued: number; oldest_min: number | null; failed: number }>(sql`
      select count(*) filter (where status = 'queued')::int as queued,
             extract(epoch from now() - min(created_at) filter (where status = 'queued'))::int / 60 as oldest_min,
             count(*) filter (where status = 'failed' and created_at > now() - interval '24 hours')::int as failed
      from sms_messages`).then((r) => r.rows),
    db.execute<{ rejected: number; warnings: number }>(sql`
      select count(*) filter (where status = 'rejected')::int as rejected, count(*) filter (where status = 'warning')::int as warnings
      from sync_ops where received_at > now() - interval '24 hours'`).then((r) => r.rows),
  ]);
  if (gatewayReady()) {
    const stuck = (sms.oldest_min ?? 0) > 30;
    checks.push({ name: "Parent SMS", ok: !stuck && sms.failed < 20, detail: `${sms.queued} waiting${stuck ? ` (oldest ${sms.oldest_min} min)` : ""} · ${sms.failed} failed today` });
  } else {
    checks.push({ name: "Parent SMS", ok: true, detail: "Gateway not set up — messages are logged only" });
  }
  checks.push({ name: "Device sync", ok: sync.rejected === 0, detail: `${sync.rejected} refused · ${sync.warnings} flagged in the last 24 h` });
  const b = await backupAge();
  if (b) checks.push(b);
  const mem = process.memoryUsage();
  checks.push({ name: "Server", ok: mem.rss < 1.5e9, detail: `Up ${Math.round((Date.now() - started) / 36e5)} h · memory ${Math.round(mem.rss / 1e6)} MB` });
  return { ok: checks.every((c) => c.ok), checks, uptimeMin: Math.round((Date.now() - started) / 6e4) };
}
