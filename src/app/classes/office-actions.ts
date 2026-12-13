"use server";

import { revalidatePath } from "next/cache";
import { randomUUID } from "node:crypto";
import { and, eq, inArray, sql } from "drizzle-orm";
import { z } from "zod";
import { db, schema } from "@/db";
import { assertPermission, audit } from "@/lib/auth";
import { parseAmount } from "@/lib/money";
import { normalizePhone } from "@/lib/phone";
import { classBranchScope, notifyClasses } from "@/lib/classes/server";
import { getClassSettings, queueSms, retrySms, sendQueued, gatewayReady, smsBalance } from "@/lib/classes/sms";
import { DEFAULT_SETTINGS, monthName, nowLK, t12 } from "@/lib/classes/rules";
import type { CResult } from "./actions";

const fail = (error: string): CResult => ({ error });
const uuid = /^[0-9a-f-]{36}$/;

async function classInScope(userBranches: string[] | null, classId: string) {
  const c = await db.query.classes.findFirst({ where: eq(schema.classes.id, classId) });
  if (!c || (userBranches && !userBranches.includes(c.branchId))) return null;
  return c;
}

/** Attendance sheet: mark a student present by hand (e.g. forgot the card). */
export async function markManual(_: CResult, fd: FormData): Promise<CResult> {
  const user = await assertPermission("classes.attendance");
  const classId = String(fd.get("classId"));
  const studentId = String(fd.get("studentId"));
  const date = String(fd.get("date"));
  if (!uuid.test(classId) || !uuid.test(studentId) || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return fail("Bad request");
  if (date > nowLK().date) return fail("Can't mark a future date");
  const c = await classInScope(classBranchScope(user), classId);
  if (!c) return fail("Class not found");
  const id = randomUUID();
  await db.insert(schema.attendance).values({ id, studentId, classId, date, at: new Date(), how: "manual", markedBy: user.id }).onConflictDoNothing();
  await audit({ userId: user.id, system: "classes", action: "attendance_manual", entity: "attendance", entityId: id, branchId: c.branchId, details: { classId, studentId, date } });
  await notifyClasses();
  revalidatePath("/classes", "layout");
  return { ok: true };
}

export async function unmark(_: CResult, fd: FormData): Promise<CResult> {
  const user = await assertPermission("classes.attendance");
  const id = String(fd.get("id"));
  const a = await db.query.attendance.findFirst({ where: eq(schema.attendance.id, id) });
  if (!a) return fail("Not found");
  const c = await classInScope(classBranchScope(user), a.classId);
  if (!c) return fail("Not allowed");
  await db.delete(schema.attendance).where(eq(schema.attendance.id, id));
  await audit({ userId: user.id, system: "classes", action: "attendance_removed", entity: "attendance", entityId: id, branchId: c.branchId, details: { classId: a.classId, studentId: a.studentId, date: a.date } });
  await notifyClasses();
  revalidatePath("/classes", "layout");
  return { ok: true };
}

/** Sends the "did not attend" SMS for one class meeting, to parents of absent students. */
export async function sendAbsentSms(_: CResult, fd: FormData): Promise<CResult> {
  const user = await assertPermission("classes.attendance");
  const classId = String(fd.get("classId"));
  const date = String(fd.get("date"));
  const c = await classInScope(classBranchScope(user), classId);
  if (!c || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return fail("Class not found");
  const settings = await getClassSettings();
  const branch = await db.query.branches.findFirst({ where: eq(schema.branches.id, c.branchId) });
  const absent = await db
    .select({ s: schema.students })
    .from(schema.enrolments)
    .innerJoin(schema.students, eq(schema.enrolments.studentId, schema.students.id))
    .where(
      and(
        eq(schema.enrolments.classId, classId),
        eq(schema.enrolments.active, true),
        eq(schema.students.active, true),
        eq(schema.students.smsOn, true),
        sql`not exists (select 1 from attendance a where a.student_id = ${schema.students.id} and a.class_id = ${classId} and a.date = ${date})`,
      ),
    );
  let n = 0;
  for (const { s } of absent) {
    if (!s.parentPhone) continue;
    await queueSms(db, { kind: "absent", ref: `absent:${classId}:${date}:${s.id}`, to: s.parentPhone, studentId: s.id, branchId: s.branchId, force: true, vars: { student: s.name.split(" ")[0], class: c.name, date, time: t12(c.startTime), branch: branch?.name ?? "" } }, settings);
    n++;
  }
  await audit({ userId: user.id, system: "classes", action: "absent_sms_sent", entity: "class", entityId: classId, branchId: c.branchId, details: { date, parents: n } });
  void sendQueued().catch(() => {});
  revalidatePath("/classes", "layout");
  return { ok: true, id: String(n) };
}

// ---------------- salaries ----------------
export async function paySalary(_: CResult, fd: FormData): Promise<CResult> {
  const user = await assertPermission("classes.salaries");
  const p = z.object({ teacherId: z.string().uuid(), branchId: z.string().uuid(), month: z.string().regex(/^\d{4}-\d{2}$/), amount: z.string(), method: z.enum(schema.PAYMENT_METHODS) }).safeParse(Object.fromEntries(fd));
  if (!p.success) return fail("Check the details");
  const scope = classBranchScope(user);
  if (scope && !scope.includes(p.data.branchId)) return fail("That branch is not yours");
  const amountCents = parseAmount(p.data.amount);
  if (!amountCents) return fail("Enter the amount paid");
  const t = await db.query.teachers.findFirst({ where: eq(schema.teachers.id, p.data.teacherId) });
  if (!t) return fail("Teacher not found");
  try {
    await db.transaction(async (tx) => {
      const [e] = await tx
        .insert(schema.expenses)
        .values({ entryDate: nowLK().date, branchId: p.data.branchId, category: "Teacher payments", paidTo: t.name, description: `${monthName(p.data.month)} class fees share`, amountCents, method: p.data.method, createdBy: user.id })
        .returning({ id: schema.expenses.id });
      await tx.insert(schema.salaryPayments).values({ teacherId: t.id, branchId: p.data.branchId, month: p.data.month, amountCents, method: p.data.method, expenseId: e.id, paidBy: user.id });
      await tx.insert(schema.auditLog).values({ userId: user.id, system: "classes", action: "salary_paid", entity: "teacher", entityId: t.id, branchId: p.data.branchId, details: { teacher: t.name, month: p.data.month, amountCents } });
    });
  } catch (e) {
    if (String((e as { code?: string }).code) === "23505") return fail(`${t.name} is already marked as paid for ${monthName(p.data.month)}`);
    throw e;
  }
  revalidatePath("/classes", "layout");
  revalidatePath("/admin", "layout");
  return { ok: true };
}

export async function undoSalary(_: CResult, fd: FormData): Promise<CResult> {
  const user = await assertPermission("classes.salaries");
  const id = String(fd.get("id"));
  const s = await db.query.salaryPayments.findFirst({ where: eq(schema.salaryPayments.id, id) });
  if (!s) return fail("Not found");
  const scope = classBranchScope(user);
  if (scope && !scope.includes(s.branchId)) return fail("Not allowed");
  await db.transaction(async (tx) => {
    if (s.expenseId) await tx.update(schema.expenses).set({ voidedAt: new Date(), voidedBy: user.id, voidReason: "Salary payment undone in Class dashboard", updatedAt: new Date() }).where(eq(schema.expenses.id, s.expenseId));
    await tx.delete(schema.salaryPayments).where(eq(schema.salaryPayments.id, id));
    await tx.insert(schema.auditLog).values({ userId: user.id, system: "classes", action: "salary_undone", entity: "teacher", entityId: s.teacherId, branchId: s.branchId, details: { month: s.month, amountCents: s.amountCents } });
  });
  revalidatePath("/classes", "layout");
  revalidatePath("/admin", "layout");
  return { ok: true };
}

// ---------------- SMS settings ----------------
export async function saveSettings(_: CResult, fd: FormData): Promise<CResult> {
  const user = await assertPermission("classes.settings");
  const tpl = (k: string) => String(fd.get(`tpl_${k}`) || "").trim().slice(0, 600);
  const t = { attendance: tpl("attendance"), fee: tpl("fee"), absent: tpl("absent") };
  if (Object.values(t).some((x) => x.length < 10)) return fail("Each message needs some text");
  const cut = Number(fd.get("defaultCutPct"));
  if (!Number.isInteger(cut) || cut < 0 || cut > 100) return fail("Default institute cut: 0 to 100");
  const value = { templates: t, send: { attendance: fd.get("send_attendance") === "on", fee: fd.get("send_fee") === "on", absent: fd.get("send_absent") === "on" }, defaultCutPct: cut };
  await db.insert(schema.classSettings).values({ key: "main", value }).onConflictDoUpdate({ target: schema.classSettings.key, set: { value, updatedAt: new Date() } });
  await audit({ userId: user.id, system: "classes", action: "settings_saved", details: value });
  revalidatePath("/classes", "layout");
  return { ok: true };
}

export async function resetTemplates(): Promise<CResult> {
  await assertPermission("classes.settings");
  const cur = await getClassSettings();
  const value = { ...cur, templates: DEFAULT_SETTINGS.templates };
  await db.insert(schema.classSettings).values({ key: "main", value }).onConflictDoUpdate({ target: schema.classSettings.key, set: { value, updatedAt: new Date() } });
  revalidatePath("/classes", "layout");
  return { ok: true };
}

export async function testSms(_: CResult, fd: FormData): Promise<CResult> {
  const user = await assertPermission("classes.settings");
  const to = normalizePhone(String(fd.get("to") || ""));
  if (!to) return fail("Enter a mobile number");
  if (!gatewayReady()) return fail("The SMS gateway is not set up on the server yet (DIALOG_ESMS_API_KEY and DIALOG_ESMS_MASK in .env)");
  await db.insert(schema.smsMessages).values({ to, text: `Test message from Dayan Kahandawala class dashboard (${user.name}).`, kind: "test", ref: `test:${randomUUID()}` });
  await sendQueued();
  const [m] = await db.select().from(schema.smsMessages).where(eq(schema.smsMessages.to, to)).orderBy(sql`created_at desc`).limit(1);
  if (m?.status === "sent") return { ok: true, id: "Sent — check the phone" };
  return fail(m?.error ? `Not sent: ${m.error}` : "Not sent yet — it will retry");
}

export async function retryFailed(): Promise<CResult> {
  await assertPermission("classes.settings");
  const rows = await db.select({ id: schema.smsMessages.id }).from(schema.smsMessages).where(inArray(schema.smsMessages.status, ["failed", "off"])).limit(500);
  await retrySms(rows.map((r) => r.id));
  revalidatePath("/classes", "layout");
  return { ok: true, id: String(rows.length) };
}

export async function checkBalance(): Promise<CResult> {
  await assertPermission("classes.settings");
  const b = await smsBalance();
  return b === null ? fail("Could not read the balance") : { ok: true, id: b };
}

