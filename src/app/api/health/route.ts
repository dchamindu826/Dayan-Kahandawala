import { timingSafeEqual } from "node:crypto";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import { getUser } from "@/lib/auth";
import { healthReport } from "@/lib/health";

export const dynamic = "force-dynamic";

const tokenOk = (t: string | null) => {
  const want = process.env.HEALTH_TOKEN;
  if (!want || !t || t.length !== want.length) return false;
  return timingSafeEqual(Buffer.from(t), Buffer.from(want));
};

/**
 * /api/health            → {"ok":true} if the database answers (public, for a simple uptime check)
 * /api/health?token=…    → full report; 503 when anything needs attention (point an uptime monitor here)
 *  (also full report for a signed-in super admin)
 */
export async function GET(req: Request) {
  const token = new URL(req.url).searchParams.get("token");
  const user = token ? null : await getUser();
  if (tokenOk(token) || user?.isSuperAdmin) {
    const r = await healthReport();
    return Response.json(r, { status: r.ok ? 200 : 503, headers: { "cache-control": "no-store" } });
  }
  try {
    await db.execute(sql`select 1`);
    return Response.json({ ok: true, time: new Date().toISOString() }, { headers: { "cache-control": "no-store" } });
  } catch {
    return Response.json({ ok: false }, { status: 503 });
  }
}
