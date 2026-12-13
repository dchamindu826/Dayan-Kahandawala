import "server-only";
import { and, eq, gt, gte, inArray, isNull, sql } from "drizzle-orm";
import { z } from "zod";
import { db, schema } from "@/db";
import type { SessionUser } from "@/lib/auth";
import { recordIncome } from "@/lib/ledger";
import { notify } from "@/lib/live";
import { lkr } from "@/lib/money";
import { addMonths, monthName, nowLK, receiptNoFor, t12 } from "./rules";
import { getClassSettings, queueSms, sendQueued } from "./sms";

/** Branches this user works with (null = all). */
export const classBranchScope = (u: SessionUser) => (u.isSuperAdmin || u.branchIds.length === 0 ? null : u.branchIds);

export async function notifyClasses() {
  await notify("classes_changed");
}

// ---------------------------------------------------------------- pull
/** What the portal needs: classes, students, this term's attendance and fees. Only changes after the first time. */
export async function pull(user: SessionUser, since: string | null) {
  const after = since ? new Date(Date.parse(since) - 5000) : new Date(0);
  const scope = classBranchScope(user);
  const serverTime = new Date().toISOString();
  const now = nowLK();
  const fromDate = new Date(Date.now() - 70 * 864e5).toISOString().slice(0, 10);
  const fromMonth = addMonths(now.month, -6);
  const inScope = <T extends { branchId: unknown }>(t: T) => (scope ? inArray(t.branchId as never, scope) : undefined);
  const changed = <T extends { updatedAt: unknown }>(t: T) => gt(t.updatedAt as never, after);

  const [classes, teachers, students, branches] = await Promise.all([
    db.select().from(schema.classes).where(and(changed(schema.classes), inScope(schema.classes))),
    db.select({ id: schema.teachers.id, name: schema.teachers.name, subject: schema.teachers.subject, updatedAt: schema.teachers.updatedAt }).from(schema.teachers).where(changed(schema.teachers)),
    db.select().from(schema.students).where(and(changed(schema.students), inScope(schema.students))),
    db.select({ id: schema.branches.id, name: schema.branches.name, hasClasses: schema.branches.hasClasses }).from(schema.branches),
  ]);

  // Enrolments, attendance and fees of students in scope
  const studentFilter = scope ? sql`student_id in (select id from students where branch_id in (${sql.join(scope.map((b) => sql`${b}`), sql`, `)}))` : sql`true`;
  const [enrolments, attendance, payments] = await Promise.all([
    db.select().from(schema.enrolments).where(and(changed(schema.enrolments), studentFilter)),
    db.select().from(schema.attendance).where(and(changed(schema.attendance), gte(schema.attendance.date, fromDate), studentFilter)),
    db.select().from(schema.feePayments).where(and(changed(schema.feePayments), gte(schema.feePayments.month, fromMonth), studentFilter)),
  ]);

  return { serverTime, full: !since, classes, teachers, students, enrolments, attendance, payments, branches };
}
export type ClassPull = Awaited<ReturnType<typeof pull>>;

// ---------------------------------------------------------------- push
const opSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("attendance.mark"),
    payload: z.object({ id: z.string().uuid(), studentId: z.string().uuid(), classId: z.string().uuid(), date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), at: z.string() }),
  }),
  z.object({
    type: z.literal("fee.pay"),
    payload: z.object({
      id: z.string().uuid(),
      studentId: z.string().uuid(),
      classId: z.string().uuid(),
      month: z.string().regex(/^\d{4}-\d{2}$/),
      amountCents: z.number().int().min(1).max(1e9),
      method: z.enum(schema.PAYMENT_METHODS),
      paidAt: z.string(),
    }),
  }),
]);
export type ClassOp = { id: string; deviceId: string; madeAt: string } & z.infer<typeof opSchema>;
export type OpResult = { id: string; status: "applied" | "warning" | "rejected"; message?: string };
const PERM: Record<ClassOp["type"], string[]> = { "attendance.mark": ["classes.portal", "classes.attendance"], "fee.pay": ["classes.portal"] };
class Reject extends Error {}

function safeDate(s: string) {
  const d = new Date(s);
  return Number.isNaN(d.getTime()) || d.getTime() > Date.now() + 60_000 ? new Date() : d;
}

export async function applyOps(user: SessionUser, raw: unknown[]): Promise<OpResult[]> {
  const results: OpResult[] = [];
  const settings = await getClassSettings();
  let changed = false;
  for (const r of raw.slice(0, 300)) {
    const base = z.object({ id: z.string().uuid(), deviceId: z.string().min(4).max(40), madeAt: z.string() }).safeParse(r);
    if (!base.success) {
      results.push({ id: String((r as { id?: string })?.id ?? ""), status: "rejected", message: "Bad change record" });
      continue;
    }
    const prior = await db.query.syncOps.findFirst({ where: eq(schema.syncOps.id, base.data.id) });
    if (prior) {
      results.push({ id: prior.id, status: prior.status, message: prior.message ?? undefined });
      continue;
    }
    const parsed = opSchema.safeParse(r);
    if (!parsed.success) {
      results.push({ id: base.data.id, status: "rejected", message: parsed.error.issues[0].message });
      continue;
    }
    if (!PERM[parsed.data.type].some((p) => user.permissions.includes(p))) {
      results.push({ id: base.data.id, status: "rejected", message: "Your role cannot do this" });
      continue;
    }
    const op = { ...base.data, ...parsed.data } as ClassOp;
    try {
      const res = await db.transaction(async (tx) => {
        const message = await apply(tx, user, op, settings);
        await tx.insert(schema.syncOps).values({ id: op.id, deviceId: op.deviceId, userId: user.id, type: op.type, payload: op.payload, status: message ? "warning" : "applied", message, madeAt: safeDate(op.madeAt) });
        return { id: op.id, status: message ? "warning" : "applied", message: message ?? undefined } as OpResult;
      });
      results.push(res);
      changed = true;
    } catch (e) {
      const message = e instanceof Reject ? e.message : "Server error while saving";
      if (!(e instanceof Reject)) console.error("class op failed", op.type, e);
      else await db.insert(schema.syncOps).values({ id: op.id, deviceId: op.deviceId, userId: user.id, type: op.type, payload: op.payload, status: "rejected", message, madeAt: safeDate(op.madeAt) }).onConflictDoNothing();
      results.push({ id: op.id, status: "rejected", message });
    }
  }
  if (changed) {
    await notifyClasses();
    void sendQueued().catch(() => {});
  }
  return results;
}

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

async function context(tx: Tx, user: SessionUser, studentId: string, classId: string) {
  const [row] = await tx
    .select({ s: schema.students, c: schema.classes, branch: schema.branches.name })
    .from(schema.students)
    .innerJoin(schema.classes, eq(schema.classes.id, classId))
    .innerJoin(schema.branches, eq(schema.branches.id, schema.students.branchId))
    .where(eq(schema.students.id, studentId));
  if (!row) throw new Reject("Student or class not found");
  const scope = classBranchScope(user);
  if (scope && !scope.includes(row.c.branchId)) throw new Reject("That class is at another branch");
  const enrolled = await tx.query.enrolments.findFirst({ where: and(eq(schema.enrolments.studentId, studentId), eq(schema.enrolments.classId, classId), eq(schema.enrolments.active, true)) });
  return { ...row, enrolled: !!enrolled };
}

async function apply(tx: Tx, user: SessionUser, op: ClassOp, settings: Awaited<ReturnType<typeof getClassSettings>>): Promise<string | null> {
  if (op.type === "attendance.mark") {
    const p = op.payload;
    const ctx = await context(tx, user, p.studentId, p.classId);
    const at = safeDate(p.at);
    const ins = await tx
      .insert(schema.attendance)
      .values({ id: p.id, studentId: p.studentId, classId: p.classId, date: p.date, at, how: "scan", markedBy: user.id })
      .onConflictDoNothing()
      .returning({ id: schema.attendance.id });
    if (!ins.length) return null; // already marked on another device
    if (ctx.s.smsOn) {
      await queueSms(tx, { kind: "attendance", ref: `attendance:${p.id}`, to: ctx.s.parentPhone, studentId: ctx.s.id, branchId: ctx.s.branchId, vars: { student: ctx.s.name.split(" ")[0], class: ctx.c.name, date: p.date, time: t12(nowLK(at).time), branch: ctx.branch } }, settings);
    }
    return ctx.enrolled ? null : `${ctx.s.name} is not enrolled in ${ctx.c.name}`;
  }

  // fee.pay
  const p = op.payload;
  const ctx = await context(tx, user, p.studentId, p.classId);
  const paidAt = safeDate(p.paidAt);
  const dup = await tx.query.feePayments.findFirst({
    where: and(eq(schema.feePayments.studentId, p.studentId), eq(schema.feePayments.classId, p.classId), eq(schema.feePayments.month, p.month), isNull(schema.feePayments.voidedAt)),
  });
  const receiptNo = receiptNoFor(p.id);
  const syncIssue = dup ? `${monthName(p.month)} was already paid (receipt ${dup.receiptNo}). Refund one of them.` : null;
  await tx.insert(schema.feePayments).values({ id: p.id, receiptNo, studentId: p.studentId, classId: p.classId, month: p.month, amountCents: p.amountCents, method: p.method, branchId: ctx.c.branchId, paidAt, createdBy: user.id, syncIssue });
  await recordIncome(tx, {
    entryDate: nowLK(paidAt).date,
    branchId: ctx.c.branchId,
    source: "class_fee",
    description: `${ctx.c.name} · ${monthName(p.month)} · ${ctx.s.name} (${ctx.s.code}) · ${receiptNo}`,
    amountCents: p.amountCents,
    method: p.method,
    refType: "fee",
    refId: p.id,
    createdBy: user.id,
  });
  await tx.insert(schema.auditLog).values({ userId: user.id, system: "classes", action: "fee_paid", entity: "fee", entityId: p.id, branchId: ctx.c.branchId, details: { receipt: receiptNo, student: ctx.s.name, class: ctx.c.name, month: p.month, amountCents: p.amountCents, device: op.deviceId } });
  if (ctx.s.smsOn) {
    await queueSms(tx, { kind: "fee", ref: `fee:${p.id}`, to: ctx.s.parentPhone, studentId: ctx.s.id, branchId: ctx.s.branchId, vars: { student: ctx.s.name.split(" ")[0], class: ctx.c.name, amount: lkr(p.amountCents), month: monthName(p.month), receipt: receiptNo, branch: ctx.branch, date: nowLK(paidAt).date } }, settings);
  }
  return syncIssue ?? (ctx.enrolled ? null : `${ctx.s.name} is not enrolled in ${ctx.c.name}`);
}

// ---------------------------------------------------------------- automatic "did not attend" SMS
/** 15 minutes after a class ends (same day), queue the absent SMS if that switch is on. */
export async function queueAutoAbsent() {
  const settings = await getClassSettings();
  if (!settings.send.absent) return 0;
  const now = nowLK();
  const n = Number(now.time.slice(0, 2)) * 60 + Number(now.time.slice(3));
  const due = (await db.select().from(schema.classes).where(and(eq(schema.classes.active, true), eq(schema.classes.dayOfWeek, now.dow)))).filter((c) => {
    const end = Number(c.endTime.slice(0, 2)) * 60 + Number(c.endTime.slice(3));
    return n >= end + 15 && n < end + 180;
  });
  let queued = 0;
  for (const c of due) {
    const branch = await db.query.branches.findFirst({ where: eq(schema.branches.id, c.branchId) });
    const absent = await db
      .select({ s: schema.students })
      .from(schema.enrolments)
      .innerJoin(schema.students, eq(schema.enrolments.studentId, schema.students.id))
      .where(
        and(
          eq(schema.enrolments.classId, c.id),
          eq(schema.enrolments.active, true),
          eq(schema.students.active, true),
          eq(schema.students.smsOn, true),
          sql`${schema.enrolments.since} <= ${now.date}`,
          sql`not exists (select 1 from attendance a where a.student_id = ${schema.students.id} and a.class_id = ${c.id} and a.date = ${now.date})`,
        ),
      );
    for (const { s } of absent) {
      if (!s.parentPhone) continue;
      await queueSms(db, { kind: "absent", ref: `absent:${c.id}:${now.date}:${s.id}`, to: s.parentPhone, studentId: s.id, branchId: s.branchId, vars: { student: s.name.split(" ")[0], class: c.name, date: now.date, time: t12(c.startTime), branch: branch?.name ?? "" } }, settings);
      queued++;
    }
  }
  if (queued) void sendQueued().catch(() => {});
  return queued;
}

const jobs = globalThis as unknown as { absentTimer?: ReturnType<typeof setInterval> };
if (!jobs.absentTimer && process.env.NEXT_PHASE !== "phase-production-build") {
  jobs.absentTimer = setInterval(() => void queueAutoAbsent().catch(() => {}), 5 * 60_000);
  jobs.absentTimer.unref?.();
}
