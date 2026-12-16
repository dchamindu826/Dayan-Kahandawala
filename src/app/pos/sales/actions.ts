"use server";

import { revalidatePath } from "next/cache";
import { and, eq, inArray, sql } from "drizzle-orm";
import { z } from "zod";
import { db, schema } from "@/db";
import { assertPermission } from "@/lib/auth";
import { branchScope } from "@/lib/ledger";
import { notifyPos } from "@/lib/pos/server";

export type VoidResult = { ok?: boolean; error?: string } | undefined;

/** Cancels a sale: pieces and products go back to stock and the income is voided. */
export async function voidSale(_: VoidResult, fd: FormData): Promise<VoidResult> {
  const user = await assertPermission("pos.stock");
  const p = z.object({ id: z.string().uuid(), reason: z.string().trim().min(3, "Say why the sale is cancelled").max(200) }).safeParse(Object.fromEntries(fd));
  if (!p.success) return { error: p.error.issues[0].message };
  const { id, reason } = p.data;
  const err = await db.transaction(async (tx) => {
    const [sale] = await tx.select().from(schema.sales).where(eq(schema.sales.id, id)).for("update");
    if (!sale) return "Sale not found";
    const scope = branchScope(user);
    if (scope && sale.branchId && !scope.includes(sale.branchId)) return "This sale belongs to another branch";
    if (sale.voidedAt) return "This sale is already cancelled";
    const now = new Date();
    const lines = await tx.select().from(schema.saleLines).where(eq(schema.saleLines.saleId, id));
    const pieceIds = lines.flatMap((l) => (l.kind === "piece" && l.itemId ? [l.itemId] : []));
    if (pieceIds.length) {
      const back = await tx
        .update(schema.costumeItems)
        .set({ status: "in_stock", updatedAt: now })
        .where(and(inArray(schema.costumeItems.id, pieceIds), eq(schema.costumeItems.status, "sold")))
        .returning({ id: schema.costumeItems.id });
      if (back.length) await tx.insert(schema.itemMovements).values(back.map((b) => ({ itemId: b.id, type: "unsold" as const, userId: user.id, note: `Sale ${sale.code} cancelled` })));
    }
    for (const l of lines) {
      if (l.kind !== "product" || !l.productId) continue;
      await tx.update(schema.products).set({ stockQty: sql`${schema.products.stockQty} + ${l.qty}`, updatedAt: now }).where(eq(schema.products.id, l.productId));
      await tx.insert(schema.productMoves).values({ productId: l.productId, type: "unsold", qty: l.qty, branchId: sale.branchId, saleId: id, userId: user.id, note: `Sale ${sale.code} cancelled` });
    }
    await tx.update(schema.sales).set({ voidedAt: now, voidedBy: user.id, voidReason: reason, updatedAt: now }).where(eq(schema.sales.id, id));
    await tx
      .update(schema.incomeEntries)
      .set({ voidedAt: now, voidedBy: user.id, voidReason: `Sale cancelled: ${reason}`.slice(0, 200), updatedAt: now })
      .where(and(eq(schema.incomeEntries.refType, "sale"), eq(schema.incomeEntries.refId, id)));
    await tx.insert(schema.auditLog).values({ userId: user.id, system: "pos", action: "sale_voided", entity: "sale", entityId: id, branchId: sale.branchId, details: { code: sale.code, totalCents: sale.totalCents, reason } });
    return null;
  });
  if (err) return { error: err };
  await notifyPos();
  revalidatePath("/pos", "layout");
  return { ok: true };
}
