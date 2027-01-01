"use server";

import { revalidatePath } from "next/cache";
import { and, eq, inArray, isNull, sql } from "drizzle-orm";
import { z } from "zod";
import { db, schema } from "@/db";
import { assertPermission } from "@/lib/auth";
import { branchScope } from "@/lib/ledger";
import { notifyPos } from "@/lib/pos/server";

export type LabelResult = { ok?: boolean; error?: string; batchNo?: number; id?: string; pieces?: number } | undefined;

const PREFIX = "DK-";
const norm = (c: string) => c.trim().toUpperCase();

/** Make a run of blank labels: DK-000001, DK-000002 … numbered on from the last one. */
export async function makeBlankLabels(_: LabelResult, fd: FormData): Promise<LabelResult> {
  const user = await assertPermission("pos.stock");
  const count = Number(fd.get("count"));
  if (!Number.isInteger(count) || count < 1 || count > 500) return { error: "Make between 1 and 500 labels at a time" };
  const batchNo = await db.transaction(async (tx) => {
    // One maker at a time, so two people never get the same numbers
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext('qr_labels'))`);
    const [{ last, lastBatch }] = (
      await tx.execute<{ last: number; lastBatch: number }>(
        sql`select coalesce(max(substring(code from 4)::int), 0) as last, coalesce(max(batch_no), 0) as "lastBatch" from qr_labels where code ~ '^DK-[0-9]+$'`,
      )
    ).rows;
    const no = Number(lastBatch) + 1;
    const codes = Array.from({ length: count }, (_, i) => `${PREFIX}${String(Number(last) + i + 1).padStart(6, "0")}`);
    await tx.insert(schema.qrLabels).values(codes.map((code) => ({ code, batchNo: no, createdBy: user.id })));
    await tx.insert(schema.auditLog).values({ userId: user.id, system: "pos", action: "blank_labels_made", entity: "label_batch", entityId: String(no), details: { count, from: codes[0], to: codes[codes.length - 1] } });
    return no;
  });
  revalidatePath("/pos/stock/blank-labels");
  return { ok: true, batchNo };
}

/** What a scanned label is: free to use, already on a piece, or not one of ours. */
export async function checkLabel(raw: string): Promise<{ status: "free" | "used" | "void" | "unknown"; piece?: string }> {
  await assertPermission("pos.stock");
  const code = norm(raw).slice(0, 40);
  const label = await db.query.qrLabels.findFirst({ where: eq(schema.qrLabels.code, code) });
  const item = await db
    .select({ part: schema.costumeParts.name })
    .from(schema.costumeItems)
    .innerJoin(schema.costumeParts, eq(schema.costumeParts.id, schema.costumeItems.partId))
    .where(eq(schema.costumeItems.code, code))
    .limit(1);
  if (item.length) return { status: "used", piece: item[0].part };
  if (!label) return { status: "unknown" };
  if (label.voidedAt) return { status: "void" };
  return label.itemId ? { status: "used" } : { status: "free" };
}

const scanLine = z.object({
  partId: z.string().uuid(),
  costCents: z.number().int().min(0).max(1e11),
  codes: z.array(z.string().trim().min(1).max(40)).min(1).max(500),
});

/** Stock in by scanning labels already stuck on the pieces. Each label's code becomes the piece's code. */
export async function stockInScanned(_: LabelResult, fd: FormData): Promise<LabelResult> {
  const user = await assertPermission("pos.stock");
  let lines: z.infer<typeof scanLine>[];
  try {
    lines = z.array(scanLine).min(1).max(100).parse(JSON.parse(String(fd.get("lines") || "[]")));
  } catch {
    return { error: "Scan at least one label" };
  }
  const codes = lines.flatMap((l) => l.codes.map(norm));
  if (codes.length > 2000) return { error: "Up to 2,000 pieces at a time" };
  if (new Set(codes).size !== codes.length) return { error: "The same label was scanned twice" };
  const branchId = String(fd.get("branchId") || "") || null;
  const scope = branchScope(user);
  if (branchId && scope && !scope.includes(branchId)) return { error: "You cannot add stock for that branch" };
  const [{ n: branchCount }] = await db.select({ n: sql<number>`count(*)::int` }).from(schema.branches);
  if (branchCount > 0 && !branchId) return { error: "Pick the branch this stock is kept at" };
  const photoId = String(fd.get("photoId") || "") || null;

  try {
    const id = await db.transaction(async (tx) => {
      const labels = await tx.select().from(schema.qrLabels).where(inArray(schema.qrLabels.code, codes)).for("update");
      const bad = codes.filter((c) => {
        const l = labels.find((x) => x.code === c);
        return !l || l.itemId || l.voidedAt;
      });
      if (bad.length) throw new Error(`Not a free label: ${bad.slice(0, 5).join(", ")}${bad.length > 5 ? ` and ${bad.length - 5} more` : ""}`);
      const taken = await tx.select({ code: schema.costumeItems.code }).from(schema.costumeItems).where(inArray(schema.costumeItems.code, codes));
      if (taken.length) throw new Error(`Already on a piece: ${taken.map((t) => t.code).slice(0, 5).join(", ")}`);
      const partIds = [...new Set(lines.map((l) => l.partId))];
      const parts = await tx.select({ id: schema.costumeParts.id }).from(schema.costumeParts).where(inArray(schema.costumeParts.id, partIds));
      if (parts.length !== partIds.length) throw new Error("A piece type was removed");

      const total = lines.reduce((a, l) => a + l.codes.length * l.costCents, 0);
      const [b] = await tx
        .insert(schema.stockBatches)
        .values({ ref: String(fd.get("ref") || "").trim().slice(0, 60) || null, supplier: String(fd.get("supplier") || "").trim().slice(0, 120) || null, note: String(fd.get("note") || "").trim().slice(0, 1000) || null, branchId, photoId, totalCents: total, createdBy: user.id })
        .returning({ id: schema.stockBatches.id });
      const now = new Date();
      for (const l of lines) {
        const inserted = await tx
          .insert(schema.costumeItems)
          .values(l.codes.map((c) => ({ code: norm(c), partId: l.partId, branchId, batchId: b.id, costCents: l.costCents })))
          .returning({ id: schema.costumeItems.id, code: schema.costumeItems.code });
        await tx.insert(schema.itemMovements).values(inserted.map((it) => ({ itemId: it.id, type: "stock_in" as const, batchId: b.id, userId: user.id, note: "Scanned a stuck label" })));
        for (const it of inserted) await tx.update(schema.qrLabels).set({ itemId: it.id, assignedAt: now }).where(eq(schema.qrLabels.code, it.code));
      }
      await tx.insert(schema.auditLog).values({ userId: user.id, system: "pos", action: "stock_in", entity: "batch", entityId: b.id, branchId, details: { pieces: codes.length, totalCents: total, byLabels: true, ref: fd.get("ref"), supplier: fd.get("supplier") } });
      return b.id;
    });
    await notifyPos();
    revalidatePath("/pos", "layout");
    return { ok: true, id, pieces: codes.length };
  } catch (e) {
    const m = e instanceof Error ? e.message : "";
    if (/^(Not a free label|Already on a piece|A piece type)/.test(m)) return { error: m };
    throw e;
  }
}

/** Put a new blank label on a piece whose label fell off or got damaged. */
export async function relabelItem(_: LabelResult, fd: FormData): Promise<LabelResult> {
  const user = await assertPermission("pos.stock");
  const p = z.object({ itemId: z.string().uuid(), code: z.string().trim().min(1).max(40) }).safeParse(Object.fromEntries(fd));
  if (!p.success) return { error: "Scan the new label" };
  const code = norm(p.data.code);
  try {
    await db.transaction(async (tx) => {
      const [item] = await tx.select().from(schema.costumeItems).where(eq(schema.costumeItems.id, p.data.itemId)).for("update");
      if (!item) throw new Error("Piece not found");
      const scope = branchScope(user);
      if (scope && item.branchId && !scope.includes(item.branchId)) throw new Error("This piece belongs to another branch");
      const [label] = await tx.select().from(schema.qrLabels).where(and(eq(schema.qrLabels.code, code), isNull(schema.qrLabels.itemId), isNull(schema.qrLabels.voidedAt))).for("update");
      if (!label) throw new Error("That is not a free blank label");
      const now = new Date();
      await tx.update(schema.costumeItems).set({ code, updatedAt: now }).where(eq(schema.costumeItems.id, item.id));
      // The old label is no longer valid, so it cannot be scanned by mistake
      await tx.update(schema.qrLabels).set({ itemId: null, voidedAt: now }).where(eq(schema.qrLabels.itemId, item.id));
      await tx.update(schema.qrLabels).set({ itemId: item.id, assignedAt: now }).where(eq(schema.qrLabels.code, code));
      await tx.insert(schema.itemMovements).values({ itemId: item.id, type: "relabel", userId: user.id, note: `${item.code} → ${code}` });
      await tx.insert(schema.auditLog).values({ userId: user.id, system: "pos", action: "item_relabel", entity: "item", entityId: item.id, branchId: item.branchId, details: { from: item.code, to: code } });
    });
  } catch (e) {
    const m = e instanceof Error ? e.message : "";
    if (/^(Piece not found|This piece belongs|That is not a free)/.test(m)) return { error: m };
    throw e;
  }
  await notifyPos();
  revalidatePath("/pos", "layout");
  return { ok: true };
}
