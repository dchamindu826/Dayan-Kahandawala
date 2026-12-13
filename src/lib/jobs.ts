import "server-only";
import { lt, sql } from "drizzle-orm";
import { db, schema } from "@/db";
// Loading these starts their own timers: SMS sending and the automatic absent SMS
import "./classes/sms";
import "./classes/server";

/**
 * Housekeeping, hourly: expired sessions, old login attempts, and very old sync
 * records (kept 6 months so a device that was offline a long time can still resend safely).
 */
export async function cleanup() {
  const now = new Date();
  const [s, a, o] = await Promise.all([
    db.delete(schema.sessions).where(lt(schema.sessions.expiresAt, now)).returning({ id: schema.sessions.id }),
    db.delete(schema.loginAttempts).where(lt(schema.loginAttempts.at, new Date(Date.now() - 30 * 864e5))).returning({ id: schema.loginAttempts.id }),
    db.delete(schema.syncOps).where(lt(schema.syncOps.receivedAt, sql`now() - interval '180 days'`)).returning({ id: schema.syncOps.id }),
  ]);
  return { sessions: s.length, attempts: a.length, syncOps: o.length };
}

const g = globalThis as unknown as { cleanupTimer?: ReturnType<typeof setInterval> };
if (!g.cleanupTimer) {
  g.cleanupTimer = setInterval(() => void cleanup().catch((e) => console.error("cleanup failed", e)), 60 * 60_000);
  g.cleanupTimer.unref?.();
  setTimeout(() => void cleanup().catch(() => {}), 30_000).unref?.();
}
