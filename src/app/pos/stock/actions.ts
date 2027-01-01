"use server";

import { revalidatePath } from "next/cache";
import { and, eq, inArray, isNull, sql } from "drizzle-orm";
import { z } from "zod";
import { db, schema } from "@/db";
import { assertPermission, audit } from "@/lib/auth";
import { branchScope } from "@/lib/ledger";
import { parseAmount } from "@/lib/money";
import { notifyPos } from "@/lib/pos/server";
import { LabelError, stockInByLabels } from "@/lib/pos/label-stock";

export type StockResult = { ok?: boolean; error?: string; id?: string } | undefined;
const fail = (error: string): StockResult => ({ error });
const done = async (id?: string): Promise<StockResult> => {
  await notifyPos();
  revalidatePath("/pos", "layout");
  return { ok: true, id };
};

const code = (max: number, what: string) =>
  z
    .string()
    .trim()
    .toUpperCase()
    .regex(new RegExp(`^[A-Z0-9]{1,${max}}$`), `${what}: letters and numbers only, up to ${max}`);
const uuidOrEmpty = z.string().uuid().or(z.literal("")).optional().transform((v) => v || null);
const money = (label: string) =>
  z
    .string()
    .optional()
    .transform((v, ctx) => {
      if (!v || !v.trim()) return 0;
      const c = parseAmount(v);
      if (c === null) {
        ctx.addIssue({ code: "custom", message: `${label}: enter an amount like 2500` });
        return z.NEVER;
      }
      return c;
    });

async function hasItems(where: "category" | "set" | "part", id: string) {
  const q =
    where === "part"
      ? sql`select 1 from costume_items where part_id = ${id} limit 1`
      : where === "set"
        ? sql`select 1 from costume_items i join costume_parts p on p.id = i.part_id where p.set_id = ${id} limit 1`
        : sql`select 1 from costume_items i join costume_parts p on p.id = i.part_id join costume_sets s on s.id = p.set_id where s.category_id = ${id} limit 1`;
  const r = await db.execute(q);
  return r.rows.length > 0;
}

// ---------------- categories ----------------
export async function saveCategory(_: StockResult, fd: FormData): Promise<StockResult> {
  const user = await assertPermission("pos.stock");
  const p = z
    .object({ id: uuidOrEmpty, name: z.string().trim().min(2, "Enter a name").max(120), code: code(6, "Code"), description: z.string().trim().max(500).optional() })
    .safeParse(Object.fromEntries(fd));
  if (!p.success) return fail(p.error.issues[0].message);
  const { id, ...v } = p.data;
  if (v.code === "JW") return fail("JW is kept for the jewellery pool");
  const clash = await db.query.costumeCategories.findFirst({ where: eq(schema.costumeCategories.code, v.code) });
  if (clash && clash.id !== id) return fail(`Code ${v.code} is already used by ${clash.name}`);
  if (id) {
    const cur = await db.query.costumeCategories.findFirst({ where: eq(schema.costumeCategories.id, id) });
    if (!cur) return fail("Category not found");
    if (cur.code !== v.code && (await hasItems("category", id))) return fail("The code is printed on QR labels already, so it can't change");
    await db.update(schema.costumeCategories).set({ ...v, description: v.description || null, updatedAt: new Date() }).where(eq(schema.costumeCategories.id, id));
  } else {
    const [r] = await db.insert(schema.costumeCategories).values({ ...v, description: v.description || null }).returning({ id: schema.costumeCategories.id });
    await audit({ userId: user.id, system: "pos", action: "category_created", entity: "category", entityId: r.id, details: v });
    return done(r.id);
  }
  await audit({ userId: user.id, system: "pos", action: "category_updated", entity: "category", entityId: id, details: v });
  return done(id);
}

// ---------------- sets ----------------
export async function saveSet(_: StockResult, fd: FormData): Promise<StockResult> {
  const user = await assertPermission("pos.stock");
  const p = z
    .object({
      id: uuidOrEmpty,
      categoryId: z.string().uuid("Pick a category"),
      name: z.string().trim().min(1, "Enter a name").max(120),
      code: code(4, "Set code"),
      description: z.string().trim().max(500).optional(),
      photoId: uuidOrEmpty,
    })
    .safeParse(Object.fromEntries(fd));
  if (!p.success) return fail(p.error.issues[0].message);
  const { id, ...v } = p.data;
  const clash = await db.query.costumeSets.findFirst({ where: and(eq(schema.costumeSets.categoryId, v.categoryId), eq(schema.costumeSets.code, v.code)) });
  if (clash && clash.id !== id) return fail(`Set code ${v.code} is already used in this category`);
  const values = { ...v, description: v.description || null };
  if (id) {
    const cur = await db.query.costumeSets.findFirst({ where: eq(schema.costumeSets.id, id) });
    if (!cur) return fail("Set not found");
    if ((cur.code !== v.code || cur.categoryId !== v.categoryId) && (await hasItems("set", id))) return fail("The code is printed on QR labels already, so it can't change");
    await db.update(schema.costumeSets).set({ ...values, updatedAt: new Date() }).where(eq(schema.costumeSets.id, id));
    await audit({ userId: user.id, system: "pos", action: "set_updated", entity: "set", entityId: id, details: v });
    return done(id);
  }
  const [r] = await db.insert(schema.costumeSets).values(values).returning({ id: schema.costumeSets.id });
  await audit({ userId: user.id, system: "pos", action: "set_created", entity: "set", entityId: r.id, details: v });
  return done(r.id);
}

// ---------------- parts ----------------
export async function savePart(_: StockResult, fd: FormData): Promise<StockResult> {
  const user = await assertPermission("pos.stock");
  const p = z
    .object({
      id: uuidOrEmpty,
      setId: uuidOrEmpty,
      name: z.string().trim().min(2, "Enter a name").max(120),
      code: code(8, "Piece code"),
      kind: z.enum(schema.PART_KINDS),
      qtyPerSet: z.coerce.number().int().min(1, "Pieces per set: 1 or more").max(50),
      valueCents: money("Replacement value"),
      rentPerDayCents: money("Rent per day"),
      photoId: uuidOrEmpty,
    })
    .safeParse(Object.fromEntries(fd));
  if (!p.success) return fail(p.error.issues[0].message);
  const { id, ...v } = p.data;
  const clash = await db.query.costumeParts.findFirst({
    where: and(v.setId ? eq(schema.costumeParts.setId, v.setId) : isNull(schema.costumeParts.setId), eq(schema.costumeParts.code, v.code)),
  });
  if (clash && clash.id !== id) return fail(`Piece code ${v.code} is already used ${v.setId ? "in this set" : "in the jewellery pool"}`);
  if (id) {
    const cur = await db.query.costumeParts.findFirst({ where: eq(schema.costumeParts.id, id) });
    if (!cur) return fail("Piece not found");
    if ((cur.code !== v.code || cur.setId !== v.setId) && (await hasItems("part", id))) return fail("The code is printed on QR labels already, so it can't change");
    await db.update(schema.costumeParts).set({ ...v, updatedAt: new Date() }).where(eq(schema.costumeParts.id, id));
    await audit({ userId: user.id, system: "pos", action: "piece_updated", entity: "part", entityId: id, details: v });
    return done(id);
  }
  // Optional: labels scanned in the same form go on pieces of this new type straight away
  let labels: string[] = [];
  try {
    labels = z.array(z.string().trim().min(1).max(40)).max(500).parse(JSON.parse(String(fd.get("labels") || "[]")));
  } catch {
    return fail("The scanned labels could not be read. Scan them again.");
  }
  const branchId = String(fd.get("branchId") || "") || null;
  const costCents = money("Cost of each piece").safeParse(fd.get("labelCost") ?? "");
  if (labels.length) {
    if (!costCents.success) return fail(costCents.error.issues[0].message);
    const scope = branchScope(user);
    if (branchId && scope && !scope.includes(branchId)) return fail("You cannot add stock for that branch");
    const [{ n }] = await db.select({ n: sql<number>`count(*)::int` }).from(schema.branches);
    if (n > 0 && !branchId) return fail("Pick the branch the scanned pieces are kept at");
  }
  const [r] = await db.insert(schema.costumeParts).values(v).returning({ id: schema.costumeParts.id });
  await audit({ userId: user.id, system: "pos", action: "piece_created", entity: "part", entityId: r.id, details: v });
  if (labels.length && costCents.success) {
    try {
      await stockInByLabels(user, [{ partId: r.id, costCents: costCents.data, codes: labels }], { branchId, note: "Labels scanned while adding the piece type" });
    } catch (e) {
      // The piece type is kept; only the labels were refused
      if (e instanceof LabelError) {
        await done(r.id);
        return fail(`Piece added, but the labels were not: ${e.message}. Use Stock in → Scan stuck labels.`);
      }
      throw e;
    }
  }
  return done(r.id);
}

// ---------------- delete ----------------
/** Remove a category, set or piece type. Refused while any piece of it is in the stock records. */
export async function deleteStock(_: StockResult, fd: FormData): Promise<StockResult> {
  const user = await assertPermission("pos.stock");
  const p = z.object({ kind: z.enum(["category", "set", "part"]), id: z.string().uuid() }).safeParse(Object.fromEntries(fd));
  if (!p.success) return fail("Nothing to delete");
  const { kind, id } = p.data;
  if (await hasItems(kind, id)) {
    return fail(
      kind === "part"
        ? "Pieces of this type are in the stock records (with their QR codes and rent history), so it can't be deleted. Retire the pieces instead."
        : `Pieces of this ${kind} are in the stock records, so it can't be deleted. Retire the pieces instead.`,
    );
  }
  let name = "";
  await db.transaction(async (tx) => {
    if (kind === "part") {
      const [r] = await tx.delete(schema.costumeParts).where(eq(schema.costumeParts.id, id)).returning({ name: schema.costumeParts.name });
      name = r?.name ?? "";
    } else if (kind === "set") {
      await tx.delete(schema.costumeParts).where(eq(schema.costumeParts.setId, id));
      const [r] = await tx.delete(schema.costumeSets).where(eq(schema.costumeSets.id, id)).returning({ name: schema.costumeSets.name });
      name = r?.name ?? "";
    } else {
      const sets = await tx.select({ id: schema.costumeSets.id }).from(schema.costumeSets).where(eq(schema.costumeSets.categoryId, id));
      if (sets.length) await tx.delete(schema.costumeParts).where(inArray(schema.costumeParts.setId, sets.map((s) => s.id)));
      await tx.delete(schema.costumeSets).where(eq(schema.costumeSets.categoryId, id));
      const [r] = await tx.delete(schema.costumeCategories).where(eq(schema.costumeCategories.id, id)).returning({ name: schema.costumeCategories.name });
      name = r?.name ?? "";
    }
  });
  if (!name) return fail("Already deleted");
  await audit({ userId: user.id, system: "pos", action: `${kind === "part" ? "piece" : kind}_deleted`, entity: kind, entityId: id, details: { name } });
  return done(id);
}

// ---------------- stock in ----------------
const lineSchema = z.object({ partId: z.string().uuid(), qty: z.number().int().min(1).max(500), costCents: z.number().int().min(0).max(1e10) });

export async function stockIn(_: StockResult, fd: FormData): Promise<StockResult> {
  const user = await assertPermission("pos.stock");
  let lines: z.infer<typeof lineSchema>[];
  try {
    lines = z.array(lineSchema).min(1, "Add at least one line").max(100).parse(JSON.parse(String(fd.get("lines") || "[]")));
  } catch (e) {
    return fail(e instanceof z.ZodError ? e.issues[0].message : "Add at least one line");
  }
  if (lines.reduce((a, l) => a + l.qty, 0) > 2000) return fail("Up to 2,000 pieces at a time");
  const branchId = String(fd.get("branchId") || "") || null;
  const scope = branchScope(user);
  if (branchId && scope && !scope.includes(branchId)) return fail("You cannot add stock for that branch");
  const [{ n: branchCount }] = await db.select({ n: sql<number>`count(*)::int` }).from(schema.branches);
  if (branchCount > 0 && !branchId) return fail("Pick the branch this stock is kept at");
  const photoId = String(fd.get("photoId") || "") || null;

  const batchId = await db.transaction(async (tx) => {
    const partIds = [...new Set(lines.map((l) => l.partId))];
    const parts = await tx
      .select({ p: schema.costumeParts, setCode: schema.costumeSets.code, catCode: schema.costumeCategories.code })
      .from(schema.costumeParts)
      .leftJoin(schema.costumeSets, eq(schema.costumeParts.setId, schema.costumeSets.id))
      .leftJoin(schema.costumeCategories, eq(schema.costumeSets.categoryId, schema.costumeCategories.id))
      .where(inArray(schema.costumeParts.id, partIds))
      .for("update", { of: schema.costumeParts });
    if (parts.length !== partIds.length) throw new Error("A piece type was removed");
    const total = lines.reduce((a, l) => a + l.qty * l.costCents, 0);
    const [b] = await tx
      .insert(schema.stockBatches)
      .values({ ref: String(fd.get("ref") || "").trim().slice(0, 60) || null, supplier: String(fd.get("supplier") || "").trim().slice(0, 120) || null, note: String(fd.get("note") || "").trim().slice(0, 1000) || null, branchId, photoId, totalCents: total, createdBy: user.id })
      .returning({ id: schema.stockBatches.id });
    for (const l of lines) {
      const row = parts.find((x) => x.p.id === l.partId)!;
      const prefix = row.p.setId ? `${row.catCode}-${row.setCode}-${row.p.code}` : `JW-${row.p.code}`;
      const start = row.p.lastNo;
      const items = Array.from({ length: l.qty }, (_, i) => ({ code: `${prefix}-${String(start + i + 1).padStart(3, "0")}`, partId: l.partId, branchId, batchId: b.id, costCents: l.costCents }));
      const inserted = await tx.insert(schema.costumeItems).values(items).returning({ id: schema.costumeItems.id });
      await tx.insert(schema.itemMovements).values(inserted.map((it) => ({ itemId: it.id, type: "stock_in" as const, batchId: b.id, userId: user.id })));
      row.p.lastNo = start + l.qty;
      await tx.update(schema.costumeParts).set({ lastNo: row.p.lastNo, updatedAt: new Date() }).where(eq(schema.costumeParts.id, l.partId));
    }
    await tx.insert(schema.auditLog).values({ userId: user.id, system: "pos", action: "stock_in", entity: "batch", entityId: b.id, branchId, details: { pieces: lines.reduce((a, l) => a + l.qty, 0), totalCents: total, ref: fd.get("ref"), supplier: fd.get("supplier") } });
    return b.id;
  });
  return done(batchId);
}

// ---------------- item status ----------------
const STATUS_MOVE = { in_stock: "repaired", damaged: "damaged", retired: "retired", lost: "lost" } as const;

export async function setItemStatus(_: StockResult, fd: FormData): Promise<StockResult> {
  const user = await assertPermission("pos.stock");
  const id = String(fd.get("id") || "");
  const status = String(fd.get("status") || "") as keyof typeof STATUS_MOVE;
  const note = String(fd.get("note") || "").trim().slice(0, 200) || null;
  if (!(status in STATUS_MOVE)) return fail("Pick a status");
  const item = await db.query.costumeItems.findFirst({ where: eq(schema.costumeItems.id, id) });
  if (!item) return fail("Piece not found");
  if (item.status === "rented") return fail("This piece is out on a bill. Punch it in first.");
  if (item.status === "sold") return fail("This piece was sold. Void the sale to bring it back.");
  if (item.status === status) return fail("Already in that state");
  const move = item.status === "lost" && status === "in_stock" ? "found" : STATUS_MOVE[status];
  await db.transaction(async (tx) => {
    await tx.update(schema.costumeItems).set({ status, note, updatedAt: new Date() }).where(eq(schema.costumeItems.id, id));
    await tx.insert(schema.itemMovements).values({ itemId: id, type: move, userId: user.id, note });
    await tx.insert(schema.auditLog).values({ userId: user.id, system: "pos", action: `item_${move}`, entity: "item", entityId: id, details: { code: item.code, from: item.status, to: status, note } });
  });
  return done(id);
}
