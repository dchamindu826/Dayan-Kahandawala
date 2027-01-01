"use server";

import { revalidatePath } from "next/cache";
import { and, eq, inArray, isNull, sql, type SQL } from "drizzle-orm";
import { db, schema } from "@/db";
import { assertPermission, audit } from "@/lib/auth";
import { classBranchScope } from "@/lib/classes/server";

export type SheetResult = { ok?: boolean; error?: string; sheetNo?: number; count?: number } | undefined;

/**
 * Put every active student whose QR was never printed on a new sheet number.
 * A student is on one sheet only, so a later sheet never repeats an earlier one.
 */
export async function makeStudentQrSheet(_: SheetResult, fd: FormData): Promise<SheetResult> {
  const user = await assertPermission("classes.people");
  const scope = classBranchScope(user);
  const branchId = String(fd.get("branchId") || "") || null;
  if (branchId && scope && !scope.includes(branchId)) return { error: "That branch is not yours" };
  const r = await db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext('student_qr_sheet'))`);
    const where: SQL[] = [eq(schema.students.active, true), isNull(schema.students.qrSheetNo)];
    if (branchId) where.push(eq(schema.students.branchId, branchId));
    else if (scope) where.push(inArray(schema.students.branchId, scope));
    const todo = await tx.select({ id: schema.students.id }).from(schema.students).where(and(...where)).limit(540);
    if (!todo.length) return null;
    const [{ last }] = (await tx.execute<{ last: number }>(sql`select coalesce(max(qr_sheet_no), 0)::int as last from students`)).rows;
    const no = Number(last) + 1;
    await tx.update(schema.students).set({ qrSheetNo: no }).where(inArray(schema.students.id, todo.map((t) => t.id)));
    return { no, count: todo.length };
  });
  if (!r) return { error: "Every student's QR is printed already. New students appear here after they are added." };
  await audit({ userId: user.id, system: "classes", action: "student_qr_sheet_made", entity: "qr_sheet", entityId: String(r.no), branchId, details: { students: r.count } });
  revalidatePath("/classes/cards/qr");
  return { ok: true, sheetNo: r.no, count: r.count };
}

/** Put one student back in the queue (a lost or damaged sticker), so the next sheet prints them again. */
export async function reprintStudentQr(_: SheetResult, fd: FormData): Promise<SheetResult> {
  const user = await assertPermission("classes.people");
  const id = String(fd.get("id") || "");
  if (!/^[0-9a-f-]{36}$/.test(id)) return { error: "Student not found" };
  const s = await db.query.students.findFirst({ where: eq(schema.students.id, id) });
  const scope = classBranchScope(user);
  if (!s || (scope && !scope.includes(s.branchId))) return { error: "Student not found" };
  await db.update(schema.students).set({ qrSheetNo: null }).where(eq(schema.students.id, id));
  revalidatePath("/classes/cards/qr");
  return { ok: true };
}
