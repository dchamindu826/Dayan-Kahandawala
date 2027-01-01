import "server-only";
import { eq, inArray } from "drizzle-orm";
import { db, schema } from "@/db";
import type { SessionUser } from "@/lib/auth";

/** A reason a label stock-in was refused, safe to show to staff. */
export class LabelError extends Error {}

export type LabelLine = { partId: string; costCents: number; codes: string[] };

/**
 * Put free blank labels on new pieces: each label's code becomes the piece's code.
 * One stock batch, one movement per piece, the labels marked as used. Throws LabelError.
 */
export async function stockInByLabels(
  user: Pick<SessionUser, "id">,
  lines: LabelLine[],
  meta: { branchId: string | null; photoId?: string | null; ref?: string; supplier?: string; note?: string },
): Promise<string> {
  const norm = (c: string) => c.trim().toUpperCase();
  const codes = lines.flatMap((l) => l.codes.map(norm));
  if (!codes.length) throw new LabelError("Scan at least one label");
  if (new Set(codes).size !== codes.length) throw new LabelError("The same label was scanned twice");
  return db.transaction(async (tx) => {
    const labels = await tx.select().from(schema.qrLabels).where(inArray(schema.qrLabels.code, codes)).for("update");
    const bad = codes.filter((c) => {
      const l = labels.find((x) => x.code === c);
      return !l || l.itemId || l.voidedAt;
    });
    if (bad.length) throw new LabelError(`Not a free label: ${bad.slice(0, 5).join(", ")}${bad.length > 5 ? ` and ${bad.length - 5} more` : ""}`);
    const taken = await tx.select({ code: schema.costumeItems.code }).from(schema.costumeItems).where(inArray(schema.costumeItems.code, codes));
    if (taken.length) throw new LabelError(`Already on a piece: ${taken.map((t) => t.code).slice(0, 5).join(", ")}`);
    const partIds = [...new Set(lines.map((l) => l.partId))];
    const parts = await tx.select({ id: schema.costumeParts.id }).from(schema.costumeParts).where(inArray(schema.costumeParts.id, partIds));
    if (parts.length !== partIds.length) throw new LabelError("A piece type was removed");

    const clip = (v: string | undefined, n: number) => (v ?? "").trim().slice(0, n) || null;
    const total = lines.reduce((a, l) => a + l.codes.length * l.costCents, 0);
    const [b] = await tx
      .insert(schema.stockBatches)
      .values({ ref: clip(meta.ref, 60), supplier: clip(meta.supplier, 120), note: clip(meta.note, 1000), branchId: meta.branchId, photoId: meta.photoId ?? null, totalCents: total, createdBy: user.id })
      .returning({ id: schema.stockBatches.id });
    const now = new Date();
    for (const l of lines) {
      const inserted = await tx
        .insert(schema.costumeItems)
        .values(l.codes.map((c) => ({ code: norm(c), partId: l.partId, branchId: meta.branchId, batchId: b.id, costCents: l.costCents })))
        .returning({ id: schema.costumeItems.id, code: schema.costumeItems.code });
      await tx.insert(schema.itemMovements).values(inserted.map((it) => ({ itemId: it.id, type: "stock_in" as const, batchId: b.id, userId: user.id, note: "Scanned a stuck label" })));
      for (const it of inserted) await tx.update(schema.qrLabels).set({ itemId: it.id, assignedAt: now }).where(eq(schema.qrLabels.code, it.code));
    }
    await tx.insert(schema.auditLog).values({ userId: user.id, system: "pos", action: "stock_in", entity: "batch", entityId: b.id, branchId: meta.branchId, details: { pieces: codes.length, totalCents: total, byLabels: true, ref: meta.ref, supplier: meta.supplier } });
    return b.id;
  });
}
