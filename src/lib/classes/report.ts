import "server-only";
import { and, eq, gte, inArray, isNull, lte, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import type { SessionUser } from "@/lib/auth";
import { classesFor } from "./queries";
import { nowLK, sessionsIn, splitFees } from "./rules";

/** Fees and attendance per class for one month. */
export async function monthReport(user: SessionUser, month: string, branchId: string | null) {
  const rows = await classesFor(user, { branchId });
  const ids = rows.map((r) => r.c.id);
  if (!ids.length) return [];
  const [enrol, paid, att] = await Promise.all([
    db.select({ classId: schema.enrolments.classId, n: sql<number>`count(*)::int` }).from(schema.enrolments).where(and(inArray(schema.enrolments.classId, ids), eq(schema.enrolments.active, true))).groupBy(schema.enrolments.classId),
    db.select({ classId: schema.feePayments.classId, n: sql<number>`count(distinct ${schema.feePayments.studentId})::int`, c: sql<number>`sum(${schema.feePayments.amountCents})::bigint`.mapWith(Number) }).from(schema.feePayments).where(and(inArray(schema.feePayments.classId, ids), eq(schema.feePayments.month, month), isNull(schema.feePayments.voidedAt))).groupBy(schema.feePayments.classId),
    db.select({ classId: schema.attendance.classId, n: sql<number>`count(*)::int` }).from(schema.attendance).where(and(inArray(schema.attendance.classId, ids), gte(schema.attendance.date, `${month}-01`), lte(schema.attendance.date, `${month}-31`))).groupBy(schema.attendance.classId),
  ]);
  const en = new Map(enrol.map((x) => [x.classId, x.n]));
  const pd = new Map(paid.map((x) => [x.classId, x]));
  const at = new Map(att.map((x) => [x.classId, x.n]));
  const today = nowLK().date;
  return rows.map(({ c, teacher, branch }) => {
    const enrolled = en.get(c.id) ?? 0;
    const p = pd.get(c.id);
    const collected = p?.c ?? 0;
    const paidCount = p?.n ?? 0;
    const sessions = sessionsIn(month, c.dayOfWeek, today).length;
    const present = at.get(c.id) ?? 0;
    const split = splitFees(collected, c.cutPct);
    return {
      c,
      teacher,
      branch,
      enrolled,
      paidCount,
      collected,
      dueCents: Math.max(0, enrolled - paidCount) * c.feeCents,
      sessions,
      rate: sessions && enrolled ? Math.round((present / (sessions * enrolled)) * 100) : null,
      institute: split.institute,
      teacherShare: split.teacher,
    };
  });
}
