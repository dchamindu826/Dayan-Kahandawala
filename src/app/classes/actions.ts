"use server";

import { revalidatePath } from "next/cache";
import { and, eq, inArray, isNull, notInArray, sql } from "drizzle-orm";
import { z } from "zod";
import { db, schema } from "@/db";
import { assertPermission, audit, type SessionUser } from "@/lib/auth";
import { parseAmount } from "@/lib/money";
import { normalizePhone } from "@/lib/phone";
import { normNic, validNic } from "@/lib/pos/rules";
import { classBranchScope, notifyClasses } from "@/lib/classes/server";
import { nowLK } from "@/lib/classes/rules";

export type CResult = { ok?: boolean; error?: string; id?: string } | undefined;
const fail = (error: string): CResult => ({ error });
async function done(id?: string): Promise<CResult> {
  await notifyClasses();
  revalidatePath("/classes", "layout");
  return { ok: true, id };
}
function inBranch(user: SessionUser, branchId: string) {
  const s = classBranchScope(user);
  return !s || s.includes(branchId);
}
const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Pick a time");
const optUuid = z.string().uuid().or(z.literal("")).optional().transform((v) => v || null);

// ---------------- classes ----------------
export async function saveClass(_: CResult, fd: FormData): Promise<CResult> {
  const user = await assertPermission("classes.classes");
  const p = z
    .object({
      id: optUuid,
      branchId: z.string().uuid("Pick the branch"),
      name: z.string().trim().min(2, "Enter the class name").max(120),
      grade: z.string().trim().max(60).optional(),
      teacherId: optUuid,
      dayOfWeek: z.coerce.number().int().min(0).max(6),
      startTime: time,
      endTime: time,
      room: z.string().trim().max(60).optional(),
      fee: z.string(),
      cutPct: z.coerce.number().int().min(0, "Institute cut: 0 to 100").max(100, "Institute cut: 0 to 100"),
    })
    .safeParse(Object.fromEntries(fd));
  if (!p.success) return fail(p.error.issues[0].message);
  const { id, fee, ...v } = p.data;
  if (v.endTime <= v.startTime) return fail("The class must end after it starts");
  const feeCents = parseAmount(fee);
  if (!feeCents) return fail("Enter the monthly fee");
  if (!inBranch(user, v.branchId)) return fail("You cannot add classes at that branch");
  const values = { ...v, grade: v.grade || null, room: v.room || null, feeCents, active: fd.get("active") !== "off" };
  if (id) {
    await db.update(schema.classes).set({ ...values, active: fd.get("active") === "on", updatedAt: new Date() }).where(eq(schema.classes.id, id));
    await audit({ userId: user.id, system: "classes", action: "class_updated", entity: "class", entityId: id, branchId: v.branchId, details: values });
    return done(id);
  }
  const [r] = await db.insert(schema.classes).values(values).returning({ id: schema.classes.id });
  await audit({ userId: user.id, system: "classes", action: "class_created", entity: "class", entityId: r.id, branchId: v.branchId, details: values });
  return done(r.id);
}

// ---------------- teachers ----------------
export async function saveTeacher(_: CResult, fd: FormData): Promise<CResult> {
  const user = await assertPermission("classes.people");
  const p = z
    .object({ id: optUuid, name: z.string().trim().min(2, "Enter the name").max(120), phone: z.string().optional(), nic: z.string().optional(), subject: z.string().trim().max(120).optional(), userId: optUuid })
    .safeParse(Object.fromEntries(fd));
  if (!p.success) return fail(p.error.issues[0].message);
  const { id, ...v } = p.data;
  const phone = v.phone ? normalizePhone(v.phone) : null;
  if (v.phone && !phone) return fail("Enter a valid mobile number");
  if (v.nic && !validNic(v.nic)) return fail("Enter a valid NIC or leave it empty");
  if (v.userId) {
    const taken = await db.query.teachers.findFirst({ where: eq(schema.teachers.userId, v.userId) });
    if (taken && taken.id !== id) return fail(`That sign-in is already linked to ${taken.name}`);
  }
  const values = { name: v.name, phone, nic: v.nic ? normNic(v.nic) : null, subject: v.subject || null, userId: v.userId, active: id ? fd.get("active") === "on" : true };
  if (id) await db.update(schema.teachers).set({ ...values, updatedAt: new Date() }).where(eq(schema.teachers.id, id));
  const r = id ? { id } : (await db.insert(schema.teachers).values(values).returning({ id: schema.teachers.id }))[0];
  await audit({ userId: user.id, system: "classes", action: id ? "teacher_updated" : "teacher_created", entity: "teacher", entityId: r.id, details: { name: v.name } });
  return done(r.id);
}

// ---------------- students ----------------
export async function saveStudent(_: CResult, fd: FormData): Promise<CResult> {
  const user = await assertPermission("classes.people");
  const p = z
    .object({
      id: optUuid,
      name: z.string().trim().min(2, "Enter the student's name").max(120),
      grade: z.string().trim().max(60).optional(),
      school: z.string().trim().max(120).optional(),
      parentName: z.string().trim().max(120).optional(),
      parentPhone: z.string().optional(),
      branchId: z.string().uuid("Pick the branch"),
      notes: z.string().trim().max(1000).optional(),
    })
    .safeParse(Object.fromEntries(fd));
  if (!p.success) return fail(p.error.issues[0].message);
  const { id, ...v } = p.data;
  if (!inBranch(user, v.branchId)) return fail("You cannot add students at that branch");
  const parentPhone = v.parentPhone ? normalizePhone(v.parentPhone) : null;
  if (v.parentPhone && !parentPhone) return fail("Enter a valid parent mobile number (for SMS)");
  const classIds = fd.getAll("classIds").map(String).filter((x) => /^[0-9a-f-]{36}$/.test(x));
  if (classIds.length) {
    const ok = await db.select({ id: schema.classes.id }).from(schema.classes).where(and(inArray(schema.classes.id, classIds), eq(schema.classes.branchId, v.branchId)));
    if (ok.length !== classIds.length) return fail("Pick classes from the student's branch");
  }
  const values = { name: v.name, grade: v.grade || null, school: v.school || null, parentName: v.parentName || null, parentPhone, branchId: v.branchId, notes: v.notes || null, smsOn: fd.get("smsOn") === "on" };

  const sid = await db.transaction(async (tx) => {
    let sid = id;
    if (sid) {
      await tx.update(schema.students).set({ ...values, active: fd.get("active") === "on", updatedAt: new Date() }).where(eq(schema.students.id, sid));
    } else {
      const [{ n }] = (await tx.execute<{ n: string }>(sql`select nextval('student_code_seq')::text as n`)).rows;
      const [r] = await tx.insert(schema.students).values({ ...values, code: `STU-${n.padStart(5, "0")}` }).returning({ id: schema.students.id });
      sid = r.id;
    }
    // Enrolments: add new ones, re-activate returning ones, stop removed ones (history kept)
    const today = nowLK().date;
    if (classIds.length) {
      await tx
        .insert(schema.enrolments)
        .values(classIds.map((classId) => ({ studentId: sid!, classId, since: today })))
        .onConflictDoUpdate({ target: [schema.enrolments.studentId, schema.enrolments.classId], set: { active: true, updatedAt: new Date() }, where: eq(schema.enrolments.active, false) });
    }
    await tx
      .update(schema.enrolments)
      .set({ active: false, updatedAt: new Date() })
      .where(and(eq(schema.enrolments.studentId, sid!), eq(schema.enrolments.active, true), classIds.length ? notInArray(schema.enrolments.classId, classIds) : undefined));
    await tx.update(schema.students).set({ updatedAt: new Date() }).where(eq(schema.students.id, sid!));
    return sid!;
  });
  await audit({ userId: user.id, system: "classes", action: id ? "student_updated" : "student_created", entity: "student", entityId: sid, branchId: v.branchId, details: { name: v.name, classes: classIds.length } });
  return done(sid);
}

/** Office correction: void a fee payment (income entry voided with it). */
export async function voidFee(_: CResult, fd: FormData): Promise<CResult> {
  const user = await assertPermission("classes.portal");
  const id = String(fd.get("id") || "");
  const reason = String(fd.get("reason") || "").trim();
  if (reason.length < 3) return fail("Give a short reason");
  const fee = await db.query.feePayments.findFirst({ where: and(eq(schema.feePayments.id, id), isNull(schema.feePayments.voidedAt)) });
  if (!fee) return fail("Payment not found or already voided");
  if (fee.branchId && !inBranch(user, fee.branchId)) return fail("That payment is at another branch");
  await db.transaction(async (tx) => {
    await tx.update(schema.feePayments).set({ voidedAt: new Date(), voidReason: reason.slice(0, 200), updatedAt: new Date() }).where(eq(schema.feePayments.id, id));
    await tx.update(schema.incomeEntries).set({ voidedAt: new Date(), voidedBy: user.id, voidReason: `Fee receipt ${fee.receiptNo} voided: ${reason}`.slice(0, 200), updatedAt: new Date() }).where(and(eq(schema.incomeEntries.refType, "fee"), eq(schema.incomeEntries.refId, id)));
    await tx.insert(schema.auditLog).values({ userId: user.id, system: "classes", action: "fee_voided", entity: "fee", entityId: id, branchId: fee.branchId, details: { receipt: fee.receiptNo, reason, amountCents: fee.amountCents } });
  });
  return done(id);
}
