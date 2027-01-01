"use server";

import { randomBytes } from "node:crypto";
import { revalidatePath } from "next/cache";
import { and, eq, inArray, sql } from "drizzle-orm";
import { z } from "zod";
import { db, schema } from "@/db";
import { assertPermission, audit, type SessionUser } from "@/lib/auth";
import { normalizePhone } from "@/lib/phone";
import { classBranchScope, notifyClasses } from "@/lib/classes/server";
import { nowLK } from "@/lib/classes/rules";
import { REG_KEYS, REG_LABEL, type RegKey } from "@/lib/classes/registrations";
import { findHeader, ingestRows, setFormToken } from "@/lib/classes/registrations-server";
import { readSheet } from "@/lib/sheet-read";

export type RegResult = { ok?: boolean; error?: string; message?: string; created?: number; failed?: { id: string; error: string }[]; token?: string } | undefined;

const inScope = (user: SessionUser, branchId: string | null) => {
  const s = classBranchScope(user);
  return !s || (branchId !== null && s.includes(branchId));
};
const refresh = () => revalidatePath("/classes", "layout");

const rowSchema = z.object({
  id: z.string().uuid(),
  data: z.record(z.string(), z.string().max(500)),
  branchId: z.string().uuid().nullable(),
  classId: z.string().uuid().nullable(),
});
type Row = z.infer<typeof rowSchema>;

function parseRows(raw: FormDataEntryValue | null): Row[] | null {
  try {
    return z.array(rowSchema).max(300).parse(JSON.parse(String(raw || "[]")));
  } catch {
    return null;
  }
}
const cleanData = (d: Record<string, string>) => Object.fromEntries(Object.entries(d).filter(([k]) => REG_KEYS.has(k)).map(([k, v]) => [k, v.trim()]));

/** Save edits made in the inbox table, without making students yet. */
async function saveEdits(user: SessionUser, rows: Row[]) {
  for (const r of rows) {
    if (r.branchId && !inScope(user, r.branchId)) throw new Error("You cannot use that branch");
    await db
      .update(schema.registrations)
      .set({ data: cleanData(r.data), branchId: r.branchId, classId: r.classId, handledBy: user.id, updatedAt: new Date() })
      .where(and(eq(schema.registrations.id, r.id), eq(schema.registrations.status, "new")));
  }
}

export async function saveRegistrations(_: RegResult, fd: FormData): Promise<RegResult> {
  const user = await assertPermission("classes.people");
  const rows = parseRows(fd.get("rows"));
  if (!rows) return { error: "The table could not be read. Reload the page and try again." };
  try {
    await saveEdits(user, rows);
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Could not save" };
  }
  refresh();
  return { ok: true, message: `Saved ${rows.length} change${rows.length === 1 ? "" : "s"}` };
}

/** Make students from the ticked registrations (their edits are saved first). */
export async function addAsStudents(_: RegResult, fd: FormData): Promise<RegResult> {
  const user = await assertPermission("classes.people");
  const rows = parseRows(fd.get("rows"));
  const ids = fd.getAll("ids").map(String).filter((x) => /^[0-9a-f-]{36}$/.test(x)).slice(0, 300);
  if (!rows) return { error: "The table could not be read. Reload the page and try again." };
  if (!ids.length) return { error: "Tick the registrations to add as students" };
  try {
    await saveEdits(user, rows);
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Could not save" };
  }
  const regs = await db.select().from(schema.registrations).where(and(inArray(schema.registrations.id, ids), eq(schema.registrations.status, "new")));
  const failed: { id: string; error: string }[] = [];
  let created = 0;
  const today = nowLK().date;
  for (const r of regs) {
    const d = r.data as Record<RegKey, string | undefined>;
    const name = (d.name || d.fullName || "").trim().slice(0, 120);
    const bad = (error: string) => failed.push({ id: r.id, error });
    if (name.length < 2) {
      bad("Add the student's name");
      continue;
    }
    if (!r.branchId) {
      bad("Pick the branch");
      continue;
    }
    if (!inScope(user, r.branchId)) {
      bad("That branch is not yours");
      continue;
    }
    const parentPhone = d.parentPhone ? normalizePhone(d.parentPhone) : null;
    if (d.parentPhone && !parentPhone) {
      bad("Parent mobile is not a Sri Lankan mobile number (07X XXX XXXX); fix it or clear it");
      continue;
    }
    if (r.classId) {
      const c = await db.query.classes.findFirst({ where: and(eq(schema.classes.id, r.classId), eq(schema.classes.branchId, r.branchId)) });
      if (!c) {
        bad("The class is not at that branch");
        continue;
      }
    }
    // Everything without its own column is kept on the student, labelled as on the form
    const main = new Set(["name", "fullName", "grade", "school", "parentName", "parentPhone", "phone", "whatsapp", "email", "address", "birthday", "message"]);
    const details = Object.fromEntries(Object.entries(d).filter(([k, v]) => v && !main.has(k)).map(([k, v]) => [REG_LABEL[k as RegKey] ?? k, String(v)]));
    const sid = await db.transaction(async (tx) => {
      const [{ n }] = (await tx.execute<{ n: string }>(sql`select nextval('student_code_seq')::text as n`)).rows;
      const [s] = await tx
        .insert(schema.students)
        .values({
          code: `STU-${n.padStart(5, "0")}`,
          name,
          fullName: d.fullName?.slice(0, 200) || null,
          grade: d.grade?.slice(0, 60) || null,
          school: d.school?.slice(0, 120) || null,
          parentName: d.parentName?.slice(0, 120) || null,
          parentPhone,
          phone: d.phone ? normalizePhone(d.phone) : null,
          whatsapp: d.whatsapp?.slice(0, 20) || null,
          email: d.email?.slice(0, 160) || null,
          address: d.address?.slice(0, 300) || null,
          birthday: d.birthday?.slice(0, 60) || null,
          details,
          notes: d.message || null,
          branchId: r.branchId!,
          smsOn: Boolean(parentPhone),
        })
        .returning({ id: schema.students.id });
      if (r.classId) await tx.insert(schema.enrolments).values({ studentId: s.id, classId: r.classId, since: today }).onConflictDoNothing();
      await tx.update(schema.registrations).set({ status: "saved", studentId: s.id, handledBy: user.id, updatedAt: new Date() }).where(eq(schema.registrations.id, r.id));
      return s.id;
    });
    await audit({ userId: user.id, system: "classes", action: "student_created", entity: "student", entityId: sid, branchId: r.branchId, details: { name, from: `registration (${r.source})` } });
    created++;
  }
  if (created) await notifyClasses();
  refresh();
  return { ok: created > 0, created, failed, error: created === 0 && failed.length ? "None were added. Fix the rows marked in red." : undefined };
}

/** Move ticked registrations out of the inbox, or back in. */
export async function setRegistrationStatus(_: RegResult, fd: FormData): Promise<RegResult> {
  const user = await assertPermission("classes.people");
  const to = fd.get("to") === "new" ? "new" : "dismissed";
  const ids = fd.getAll("ids").map(String).filter((x) => /^[0-9a-f-]{36}$/.test(x)).slice(0, 300);
  if (!ids.length) return { error: "Tick the registrations first" };
  await db
    .update(schema.registrations)
    .set({ status: to, handledBy: user.id, updatedAt: new Date() })
    .where(and(inArray(schema.registrations.id, ids), eq(schema.registrations.status, to === "new" ? "dismissed" : "new")));
  refresh();
  return { ok: true };
}

/** Upload an Excel (.xlsx) or CSV file: every row becomes a registration in the inbox. */
export async function importRegistrations(_: RegResult, fd: FormData): Promise<RegResult> {
  const user = await assertPermission("classes.people");
  const file = fd.get("file");
  if (!(file instanceof File) || file.size === 0) return { error: "Choose the Excel or CSV file" };
  if (file.size > 8 * 1024 * 1024) return { error: "The file is bigger than 8 MB" };
  const branchId = String(fd.get("branchId") || "") || null;
  if (branchId && !inScope(user, branchId)) return { error: "You cannot use that branch" };
  let rows: string[][];
  try {
    rows = readSheet(Buffer.from(await file.arrayBuffer()), file.name);
  } catch (e) {
    return { error: e instanceof Error ? e.message : "The file could not be read" };
  }
  const h = findHeader(rows);
  if (h < 0) return { error: "No header row found. The first row should have the column names, like NAME WITH INITIALS." };
  const body = rows.slice(h + 1).filter((r) => r.some((c) => String(c).trim()));
  if (body.length > 3000) return { error: "Up to 3,000 rows at a time" };
  const r = await ingestRows(rows[h], body, "excel", branchId);
  await audit({ userId: user.id, system: "classes", action: "registrations_imported", entity: "registration", details: { file: file.name.slice(0, 120), ...r } });
  refresh();
  return { ok: true, message: `${r.added} added to the inbox${r.skipped ? `, ${r.skipped} skipped (already in, or blank)` : ""}` };
}

/** Make a new key for the Google Form link. The old key stops working. Shown once. */
export async function makeFormKey(): Promise<RegResult> {
  const user = await assertPermission("classes.settings");
  const token = randomBytes(24).toString("base64url");
  await setFormToken(token);
  await audit({ userId: user.id, system: "classes", action: "form_key_made", entity: "setting", details: {} });
  refresh();
  return { ok: true, token };
}
