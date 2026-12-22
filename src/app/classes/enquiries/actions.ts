"use server";

import { revalidatePath } from "next/cache";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { db, schema } from "@/db";
import { assertPermission } from "@/lib/auth";
import { branchScope } from "@/lib/ledger";

export async function setEnquiryStatus(fd: FormData) {
  const user = await assertPermission("classes.people");
  const p = z.object({ id: z.string().uuid(), status: z.enum(schema.ENQUIRY_STATUS) }).safeParse(Object.fromEntries(fd));
  if (!p.success) return;
  const e = await db.query.enquiries.findFirst({ where: eq(schema.enquiries.id, p.data.id) });
  if (!e) return;
  const scope = branchScope(user);
  if (scope && e.branchId && !scope.includes(e.branchId)) return;
  await db.update(schema.enquiries).set({ status: p.data.status, handledBy: user.id, updatedAt: new Date() }).where(eq(schema.enquiries.id, e.id));
  await db.insert(schema.auditLog).values({ userId: user.id, system: "classes", action: "enquiry_status", entity: "enquiry", entityId: e.id, branchId: e.branchId, details: { from: e.status, to: p.data.status, name: e.name } });
  revalidatePath("/classes", "layout");
}
