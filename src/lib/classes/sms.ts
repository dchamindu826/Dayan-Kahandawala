import "server-only";
import { and, eq, inArray, lt, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { DEFAULT_SETTINGS, fillTemplate, type ClassSettings, type SmsKind } from "./rules";

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

/**
 * Dialog eSMS (message-via-url API):
 *   GET {base}/create/url-campaign?esmsqk=KEY&list=947XXXXXXXX&source_address=MASK&message=TEXT
 * The answer is a bare code in the body: "1" = accepted; 2001/2011 = try again; others = failed.
 * The key and mask live only in the server's .env.
 */
const BASE = () => process.env.DIALOG_ESMS_URL || "https://e-sms.dialog.lk/api/v1/message-via-url";
export const gatewayReady = () => Boolean(process.env.DIALOG_ESMS_API_KEY && process.env.DIALOG_ESMS_MASK);
const RETRY = new Set(["2001", "2011"]);
const CODES: Record<string, string> = {
  "2002": "Bad request",
  "2003": "Empty number list",
  "2004": "Empty message",
  "2005": "Invalid number",
  "2006": "Account cannot send by URL — ask Dialog to enable it",
  "2007": "Invalid API key",
  "2008": "Not enough SMS balance",
  "2009": "Number blocked for this mask",
  "2010": "Package not eligible",
  "2012": "Sender mask is not registered (check spelling and capitals)",
};

export async function getClassSettings(): Promise<ClassSettings> {
  const row = await db.query.classSettings.findFirst({ where: eq(schema.classSettings.key, "main") });
  const v = (row?.value ?? {}) as Partial<ClassSettings>;
  return {
    templates: { ...DEFAULT_SETTINGS.templates, ...(v.templates ?? {}) },
    send: { ...DEFAULT_SETTINGS.send, ...(v.send ?? {}) },
    defaultCutPct: v.defaultCutPct ?? DEFAULT_SETTINGS.defaultCutPct,
  };
}

/** Queue one parent SMS (inside the caller's transaction). Same ref twice is ignored. */
export async function queueSms(
  tx: Tx | typeof db,
  m: { kind: SmsKind; ref: string; to: string | null; studentId: string; branchId: string | null; vars: Record<string, string>; force?: boolean },
  settings?: ClassSettings,
) {
  const s = settings ?? (await getClassSettings());
  if (!m.force && !s.send[m.kind]) return;
  if (!m.to) return;
  const text = fillTemplate(s.templates[m.kind], m.vars).slice(0, 600);
  await tx
    .insert(schema.smsMessages)
    .values({ to: m.to, text, kind: m.kind, studentId: m.studentId, branchId: m.branchId, ref: m.ref, status: gatewayReady() ? "queued" : "off", error: gatewayReady() ? null : "SMS gateway not set up" })
    .onConflictDoNothing({ target: schema.smsMessages.ref });
}

async function sendOne(to: string, text: string): Promise<{ ok: true } | { ok: false; retry: boolean; error: string }> {
  const q = new URLSearchParams({ esmsqk: process.env.DIALOG_ESMS_API_KEY!, list: `94${to.slice(1)}`, source_address: process.env.DIALOG_ESMS_MASK!, message: text });
  try {
    const r = await fetch(`${BASE()}/create/url-campaign?${q}`, { signal: AbortSignal.timeout(15_000), cache: "no-store" });
    const code = (await r.text()).trim().split("|")[0].trim();
    if (code === "1") return { ok: true };
    return { ok: false, retry: RETRY.has(code) || !r.ok, error: CODES[code] ?? `Gateway answered ${code.slice(0, 40) || r.status}` };
  } catch (e) {
    return { ok: false, retry: true, error: `Could not reach Dialog (${(e as Error).name})` };
  }
}

let running: Promise<number> | null = null;
/** Sends waiting messages. Safe to call often; runs one batch at a time. Returns how many were sent. */
export function sendQueued(): Promise<number> {
  if (!gatewayReady()) return Promise.resolve(0);
  running ??= (async () => {
    let sent = 0;
    try {
      const batch = await db
        .select()
        .from(schema.smsMessages)
        .where(and(eq(schema.smsMessages.status, "queued"), lt(schema.smsMessages.attempts, 5)))
        .orderBy(schema.smsMessages.createdAt)
        .limit(25);
      for (const m of batch) {
        const r = await sendOne(m.to, m.text);
        if (r.ok) sent++;
        await db
          .update(schema.smsMessages)
          .set(
            r.ok
              ? { status: "sent", sentAt: new Date(), attempts: m.attempts + 1, error: null }
              : { status: r.retry && m.attempts + 1 < 5 ? "queued" : "failed", attempts: m.attempts + 1, error: r.error },
          )
          .where(eq(schema.smsMessages.id, m.id));
      }
    } finally {
      running = null;
    }
    return sent;
  })();
  return running;
}

/** Put failed or "gateway off" messages back in the queue. */
export async function retrySms(ids: string[]) {
  if (!ids.length) return;
  await db
    .update(schema.smsMessages)
    .set({ status: gatewayReady() ? "queued" : "off", attempts: 0, error: gatewayReady() ? null : "SMS gateway not set up" })
    .where(and(inArray(schema.smsMessages.id, ids), inArray(schema.smsMessages.status, ["failed", "off"])));
  void sendQueued();
}

export async function smsBalance(): Promise<string | null> {
  if (!gatewayReady()) return null;
  try {
    const r = await fetch(`${BASE()}/check/balance?${new URLSearchParams({ esmsqk: process.env.DIALOG_ESMS_API_KEY! })}`, { signal: AbortSignal.timeout(10_000), cache: "no-store" });
    const [code, bal] = (await r.text()).trim().split("|");
    return code.trim() === "1" ? (bal?.trim() ?? "?") : null;
  } catch {
    return null;
  }
}

// Retry waiting messages every minute while the server runs
const g = globalThis as unknown as { smsTimer?: ReturnType<typeof setInterval> };
if (!g.smsTimer && process.env.NEXT_PHASE !== "phase-production-build") {
  g.smsTimer = setInterval(() => void sendQueued().catch(() => {}), 60_000);
  g.smsTimer.unref?.();
}

