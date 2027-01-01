import "server-only";
import { createHash, timingSafeEqual } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { excelDate } from "@/lib/sheet-read";
import { digits, mapRow, usable } from "./registrations";


/** The same person's same answer is one registration, whether it came from the form or a spreadsheet. */
export function dedupeKey(data: Record<string, string>, raw: Record<string, string>): string {
  const who = (data.fullName || data.name || "").toLowerCase().replace(/[^a-z\u0d80-\u0dff]/g, "");
  const tel = digits(data.whatsapp || data.phone || data.parentPhone || "").slice(-9);
  const base = who || tel ? `${who}|${tel}|${(data.submitted || "").replace(/\D/g, "")}` : JSON.stringify(raw);
  return createHash("sha256").update(base).digest("hex");
}


const DATE_COL = /submit|timestamp|birth/i;

/**
 * Put spreadsheet or form rows in the registrations inbox. The first row with a name column is the header.
 * Rows already in the inbox (same person, same answer) are skipped, so a file or the form can be sent again safely.
 */
export async function ingestRows(headers: string[], rows: unknown[][], source: "form" | "excel", branchId: string | null = null) {
  let added = 0;
  let skipped = 0;
  for (const r of rows) {
    const vals = r.map((v, i) => (DATE_COL.test(String(headers[i] ?? "")) ? excelDate(String(v ?? "")) : v));
    const { raw, data } = mapRow(headers, vals);
    if (!usable(data)) {
      skipped++;
      continue;
    }
    const submitted = Date.parse(data.submitted ?? "");
    const ins = await db
      .insert(schema.registrations)
      .values({ source, dedupeKey: dedupeKey(data, raw), raw, data, branchId, submittedAt: Number.isFinite(submitted) ? new Date(submitted) : null })
      .onConflictDoNothing({ target: schema.registrations.dedupeKey })
      .returning({ id: schema.registrations.id });
    if (ins.length) added++;
    else skipped++;
  }
  return { added, skipped };
}

/** The header row: the first of the top 10 rows that names a student. */
export function findHeader(rows: string[][]): number {
  return rows.slice(0, 10).findIndex((r) => r.some((c) => /name/i.test(String(c))));
}

// ---------------- Google Form link token ----------------
const TOKEN_KEY = "form_sync_token";
const sha = (s: string) => createHash("sha256").update(s).digest("hex");

export async function setFormToken(token: string) {
  await db
    .insert(schema.classSettings)
    .values({ key: TOKEN_KEY, value: { hash: sha(token), at: new Date().toISOString() } })
    .onConflictDoUpdate({ target: schema.classSettings.key, set: { value: { hash: sha(token), at: new Date().toISOString() }, updatedAt: sql`now()` } });
}

export async function formTokenInfo(): Promise<{ at: string } | null> {
  const row = await db.query.classSettings.findFirst({ where: eq(schema.classSettings.key, TOKEN_KEY) });
  const v = row?.value as { hash?: string; at?: string } | undefined;
  return v?.hash ? { at: v.at ?? "" } : null;
}

export async function checkFormToken(token: string | null): Promise<boolean> {
  if (!token || token.length < 20 || token.length > 200) return false;
  const row = await db.query.classSettings.findFirst({ where: eq(schema.classSettings.key, TOKEN_KEY) });
  const hash = (row?.value as { hash?: string } | undefined)?.hash;
  if (!hash) return false;
  const a = Buffer.from(sha(token), "hex");
  const b = Buffer.from(hash, "hex");
  return a.length === b.length && timingSafeEqual(a, b);
}
