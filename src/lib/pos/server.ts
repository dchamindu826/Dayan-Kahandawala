import "server-only";
import { and, eq, gt, gte, inArray, isNull, sql } from "drizzle-orm";
import { z } from "zod";
import { db, schema } from "@/db";
import type { SessionUser } from "@/lib/auth";
import { recordIncome } from "@/lib/ledger";
import { notify } from "@/lib/live";
import { normalizePhone } from "@/lib/phone";
import { billCodeFor, DEFAULT_DISCOUNTS, DEFAULT_RULES, DEFAULT_TIERS, normNic, saleCodeFor, todayLK, validNic } from "./rules";

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

// ---------------------------------------------------------------- defaults
let defaultsChecked = false;
/** First run only: default loyalty rules, discounts and tiers (all editable later). */
export async function ensurePosDefaults() {
  if (defaultsChecked) return;
  await db.transaction(async (tx) => {
    const [{ n }] = await tx.select({ n: sql<number>`count(*)::int` }).from(schema.loyaltyRules);
    if (n > 0) return;
    await tx.insert(schema.loyaltyRules).values(DEFAULT_RULES);
    const tiers = await tx.insert(schema.loyaltyTiers).values(DEFAULT_TIERS).returning();
    await tx.insert(schema.loyaltyDiscounts).values(
      DEFAULT_DISCOUNTS.map((d) => ({ ...d, param: d.cond === "TIER" ? (tiers.find((t) => t.name === d.param)?.id ?? null) : d.param })),
    );
  });
  defaultsChecked = true;
}

// ---------------------------------------------------------------- live updates
/** Tell every open POS screen that data changed (they pull the changes). */
export async function notifyPos() {
  await notify("pos_changed");
}

// ---------------------------------------------------------------- pull
/** Everything the counter needs, or only what changed since `since` (ISO time). */
export async function pull(since: string | null) {
  await ensurePosDefaults();
  // Small overlap so a change committed in the same instant is never missed; the device merges by id
  const after = since ? new Date(Date.parse(since) - 5000) : new Date(0);
  const changed = <T extends { updatedAt: unknown }>(t: T) => gt(t.updatedAt as never, after);
  const serverTime = new Date().toISOString();

  // A first pull brings the last 60 days of sales; later pulls bring whatever changed
  const salesAfter = since ? after : new Date(Date.now() - 60 * 864e5);
  const [categories, sets, parts, items, customers, rentals, discounts, rules, tiers, branches, products, sales] = await Promise.all([
    db.select().from(schema.costumeCategories).where(changed(schema.costumeCategories)),
    db.select().from(schema.costumeSets).where(changed(schema.costumeSets)),
    db.select().from(schema.costumeParts).where(changed(schema.costumeParts)),
    db
      .select({ id: schema.costumeItems.id, code: schema.costumeItems.code, partId: schema.costumeItems.partId, branchId: schema.costumeItems.branchId, costCents: schema.costumeItems.costCents, status: schema.costumeItems.status, note: schema.costumeItems.note, updatedAt: schema.costumeItems.updatedAt })
      .from(schema.costumeItems)
      .where(changed(schema.costumeItems)),
    db.select().from(schema.customers).where(changed(schema.customers)),
    db.select().from(schema.rentals).where(changed(schema.rentals)),
    db.select().from(schema.loyaltyDiscounts),
    db.select().from(schema.loyaltyRules),
    db.select().from(schema.loyaltyTiers),
    db.select({ id: schema.branches.id, name: schema.branches.name, hasPos: schema.branches.hasPos }).from(schema.branches),
    db
      .select({ id: schema.products.id, code: schema.products.code, name: schema.products.name, priceCents: schema.products.priceCents, stockQty: schema.products.stockQty, lowAt: schema.products.lowAt, active: schema.products.active })
      .from(schema.products)
      .where(changed(schema.products)),
    db.select().from(schema.sales).where(gte(schema.sales.updatedAt, salesAfter)),
  ]);
  // Ids of every category, set and piece type still there, so devices drop ones deleted in the stock hub
  const [liveCats, liveSets, liveParts] = since
    ? await Promise.all([
        db.select({ id: schema.costumeCategories.id }).from(schema.costumeCategories),
        db.select({ id: schema.costumeSets.id }).from(schema.costumeSets),
        db.select({ id: schema.costumeParts.id }).from(schema.costumeParts),
      ])
    : [null, null, null];
  const saleLines = sales.length ? await db.select().from(schema.saleLines).where(inArray(schema.saleLines.saleId, sales.map((s) => s.id))) : [];
  const lines = rentals.length
    ? await db.select().from(schema.rentalItems).where(inArray(schema.rentalItems.rentalId, rentals.map((r) => r.id)))
    : [];
  const byRental = new Map<string, typeof lines>();
  lines.forEach((l) => byRental.set(l.rentalId, [...(byRental.get(l.rentalId) ?? []), l]));

  return {
    serverTime,
    full: !since,
    live: liveCats && liveSets && liveParts ? { categories: liveCats.map((r) => r.id), sets: liveSets.map((r) => r.id), parts: liveParts.map((r) => r.id) } : null,
    categories,
    sets,
    parts,
    items,
    customers,
    rentals: rentals.map((r) => ({
      ...r,
      items: (byRental.get(r.id) ?? []).map((l) => ({
        itemId: l.itemId,
        returnedAt: l.returnedAt?.toISOString() ?? null,
        missing: l.missing,
        damageCents: l.damageCents,
        damageNote: l.damageNote,
      })),
    })),
    loyalty: { discounts, rules, tiers },
    branches,
    products,
    sales: sales.map((s) => ({
      id: s.id,
      code: s.code,
      branchId: s.branchId,
      buyerName: s.buyerName,
      buyerPhone: s.buyerPhone,
      subtotalCents: s.subtotalCents,
      discountCents: s.discountCents,
      totalCents: s.totalCents,
      method: s.method,
      note: s.note,
      soldAt: s.soldAt.toISOString(),
      createdBy: s.createdBy,
      syncIssue: s.syncIssue,
      voidedAt: s.voidedAt?.toISOString() ?? null,
      voidReason: s.voidReason,
      lines: saleLines.filter((l) => l.saleId === s.id).map((l) => ({ kind: l.kind, itemId: l.itemId, productId: l.productId, description: l.description, qty: l.qty, unitCents: l.unitCents })),
    })),
  };
}
export type PullResult = Awaited<ReturnType<typeof pull>>;

// ---------------------------------------------------------------- push (apply device ops)
const money = z.number().int().min(0).max(1e11);
const price = z.number().int().min(1, "Every line needs a price more than zero").max(1e11);
const customerIn = z.object({
  nic: z.string().refine(validNic, "Enter a valid NIC number"),
  name: z.string().trim().min(2, "Enter the customer's name").max(120),
  phone: z.string().optional().nullable(),
  fbFollower: z.boolean().optional(),
  notes: z.string().max(1000).optional().nullable(),
});

const opSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("rental.issue"),
    payload: z.object({
      id: z.string().uuid(),
      branchId: z.string().uuid().nullable(),
      customer: customerIn,
      event: z.string().max(120).optional().nullable(),
      outDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      days: z.number().int().min(1).max(365),
      dueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      itemIds: z.array(z.string().uuid()).min(1, "Scan at least one piece").max(500),
      rentCents: money,
      discounts: z.array(z.object({ id: z.string(), name: z.string().max(80), amountCents: money, manual: z.boolean().optional() })).max(20),
      depositCents: money,
      method: z.enum(schema.PAYMENT_METHODS),
      issuedAt: z.string(),
    }),
  }),
  z.object({
    type: z.literal("rental.return"),
    payload: z.object({
      rentalId: z.string().uuid(),
      returnedAt: z.string(),
      items: z.array(z.object({ itemId: z.string().uuid(), damageCents: money.default(0), damageNote: z.string().max(200).optional().nullable(), needsRepair: z.boolean().optional() })).min(1),
    }),
  }),
  z.object({ type: z.literal("rental.settle"), payload: z.object({ rentalId: z.string().uuid(), settledAt: z.string() }) }),
  z.object({ type: z.literal("customer.save"), payload: customerIn }),
  z.object({
    type: z.literal("sale.create"),
    payload: z.object({
      id: z.string().uuid(),
      branchId: z.string().uuid().nullable(),
      buyerName: z.string().trim().max(120).optional().nullable(),
      buyerPhone: z.string().trim().max(20).optional().nullable(),
      lines: z
        .array(
          z.discriminatedUnion("kind", [
            z.object({ kind: z.literal("piece"), itemId: z.string().uuid(), description: z.string().trim().min(1).max(160), qty: z.literal(1), unitCents: price }),
            z.object({ kind: z.literal("product"), productId: z.string().uuid(), description: z.string().trim().min(1).max(160), qty: z.number().int().min(1).max(10000), unitCents: price }),
            z.object({ kind: z.literal("custom"), description: z.string().trim().min(2, "Describe the custom item").max(160), qty: z.number().int().min(1).max(10000), unitCents: price }),
          ]),
        )
        .min(1, "Add at least one item")
        .max(200),
      discountCents: money,
      method: z.enum(schema.PAYMENT_METHODS),
      note: z.string().trim().max(200).optional().nullable(),
      soldAt: z.string(),
    }),
  }),
]);

export type DeviceOp = { id: string; deviceId: string; madeAt: string } & z.infer<typeof opSchema>;
export type OpResult = { id: string; status: "applied" | "warning" | "rejected"; message?: string };

const PERM: Record<DeviceOp["type"], string[]> = {
  "rental.issue": ["pos.punch_out"],
  "rental.return": ["pos.punch_in"],
  "rental.settle": ["pos.punch_in"],
  "customer.save": ["pos.customers", "pos.punch_out"],
  "sale.create": ["pos.sell"],
};

class Reject extends Error {}

/** A user tied to some branches may only work on those branches' bills. */
function inScope(user: SessionUser, branchId: string | null) {
  if (user.isSuperAdmin || !user.branchIds.length || !branchId) return true;
  return user.branchIds.includes(branchId);
}

export async function applyOps(user: SessionUser, raw: unknown[]): Promise<OpResult[]> {
  const results: OpResult[] = [];
  let changed = false;
  for (const r of raw.slice(0, 200)) {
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
    let res: OpResult;
    if (!parsed.success) {
      res = { id: base.data.id, status: "rejected", message: parsed.error.issues[0].message };
    } else if (!PERM[parsed.data.type].some((p) => user.permissions.includes(p))) {
      res = { id: base.data.id, status: "rejected", message: "Your role cannot do this" };
    } else {
      const op = { ...base.data, ...parsed.data } as DeviceOp;
      try {
        res = await db.transaction(async (tx) => {
          const message = await apply(tx, user, op);
          await tx.insert(schema.syncOps).values({ id: op.id, deviceId: op.deviceId, userId: user.id, type: op.type, payload: op.payload, status: message ? "warning" : "applied", message, madeAt: safeDate(op.madeAt) });
          return { id: op.id, status: message ? "warning" : "applied", message: message ?? undefined } as OpResult;
        });
        changed = true;
      } catch (e) {
        const message = e instanceof Reject ? e.message : "Server error while saving";
        if (!(e instanceof Reject)) console.error("pos op failed", op.type, e);
        res = { id: op.id, status: "rejected", message };
        // Remember rejections too, so a resend gets the same answer
        if (e instanceof Reject) {
          await db.insert(schema.syncOps).values({ id: op.id, deviceId: op.deviceId, userId: user.id, type: op.type, payload: op.payload, status: "rejected", message, madeAt: safeDate(op.madeAt) }).onConflictDoNothing();
        }
      }
    }
    results.push(res);
  }
  if (changed) await notifyPos();
  return results;
}

function safeDate(s: string) {
  const d = new Date(s);
  const now = Date.now();
  // Device clocks can be wrong; never accept times in the future
  return Number.isNaN(d.getTime()) || d.getTime() > now + 60_000 ? new Date(now) : d;
}

async function upsertCustomer(tx: Tx, c: z.infer<typeof customerIn>) {
  const nic = normNic(c.nic);
  const phone = c.phone ? normalizePhone(c.phone) : null;
  const existing = await tx.query.customers.findFirst({ where: eq(schema.customers.nic, nic) });
  if (existing) {
    await tx
      .update(schema.customers)
      .set({
        name: c.name.trim(),
        phone: phone ?? existing.phone,
        fbFollower: c.fbFollower ?? existing.fbFollower,
        notes: c.notes === undefined ? existing.notes : c.notes,
        updatedAt: new Date(),
      })
      .where(eq(schema.customers.id, existing.id));
    return existing.id;
  }
  const [row] = await tx
    .insert(schema.customers)
    .values({ nic, name: c.name.trim(), phone, fbFollower: !!c.fbFollower, notes: c.notes ?? null })
    .returning({ id: schema.customers.id });
  return row.id;
}

/** Applies one op inside a transaction. Returns a warning message, or null. Throws Reject to refuse. */
async function apply(tx: Tx, user: SessionUser, op: DeviceOp): Promise<string | null> {
  const audit = (action: string, entityId: string, branchId: string | null, details: Record<string, unknown>) =>
    tx.insert(schema.auditLog).values({ userId: user.id, system: "pos", action, entity: "rental", entityId, branchId, details: { ...details, device: op.deviceId } });

  switch (op.type) {
    case "customer.save": {
      const id = await upsertCustomer(tx, op.payload);
      await tx.insert(schema.auditLog).values({ userId: user.id, system: "pos", action: "customer_saved", entity: "customer", entityId: id, details: { nic: normNic(op.payload.nic), name: op.payload.name } });
      return null;
    }

    case "rental.issue": {
      const p = op.payload;
      if (await tx.query.rentals.findFirst({ where: eq(schema.rentals.id, p.id) })) return null;
      if (p.branchId && !(await tx.query.branches.findFirst({ where: eq(schema.branches.id, p.branchId) }))) throw new Reject("Unknown branch");
      if (!inScope(user, p.branchId)) throw new Reject("You cannot issue for that branch");
      const customerId = await upsertCustomer(tx, p.customer);
      const ids = [...new Set(p.itemIds)];
      const items = await tx.select().from(schema.costumeItems).where(inArray(schema.costumeItems.id, ids)).for("update");
      if (items.length !== ids.length) throw new Reject("Some pieces on this bill are not in the stock list");
      const busy = items.filter((i) => i.status !== "in_stock");
      const discountCents = Math.min(p.rentCents, p.discounts.reduce((a, d) => a + d.amountCents, 0));
      const netRentCents = p.rentCents - discountCents;
      const issuedAt = safeDate(p.issuedAt);
      const syncIssue = busy.length ? `Already marked ${busy.map((b) => `${b.code} (${b.status.replace("_", " ")})`).join(", ")} when this bill synced` : null;

      await tx.insert(schema.rentals).values({
        id: p.id,
        billCode: billCodeFor(p.id),
        customerId,
        branchId: p.branchId,
        event: p.event?.trim() || null,
        outDate: p.outDate,
        days: p.days,
        dueDate: p.dueDate,
        rentCents: p.rentCents,
        discountCents,
        netRentCents,
        depositCents: p.depositCents,
        discounts: p.discounts,
        method: p.method,
        createdBy: user.id,
        issuedAt,
        syncIssue,
      });
      await tx.insert(schema.rentalItems).values(ids.map((itemId) => ({ rentalId: p.id, itemId })));
      await tx.update(schema.costumeItems).set({ status: "rented", updatedAt: new Date() }).where(inArray(schema.costumeItems.id, ids));
      await tx.insert(schema.itemMovements).values(ids.map((itemId) => ({ itemId, type: "rent_out" as const, rentalId: p.id, userId: user.id, at: issuedAt })));
      if (netRentCents > 0) {
        await recordIncome(tx, {
          entryDate: p.outDate > todayLK() ? todayLK() : p.outDate,
          branchId: p.branchId,
          source: "pos_rent",
          description: `Costume rent ${billCodeFor(p.id)} · ${p.customer.name.trim()} · ${ids.length} pcs`,
          amountCents: netRentCents,
          method: p.method,
          refType: "rental",
          refId: p.id,
          createdBy: user.id,
        });
      }
      await audit("items_issued", p.id, p.branchId, { bill: billCodeFor(p.id), customer: p.customer.name, pieces: ids.length, rentCents: p.rentCents, discountCents, depositCents: p.depositCents, manualDiscounts: p.discounts.filter((d) => d.manual).map((d) => d.name) });
      return syncIssue;
    }

    case "sale.create": {
      const p = op.payload;
      if (await tx.query.sales.findFirst({ where: eq(schema.sales.id, p.id) })) return null;
      if (p.branchId && !(await tx.query.branches.findFirst({ where: eq(schema.branches.id, p.branchId) }))) throw new Reject("Unknown branch");
      if (!inScope(user, p.branchId)) throw new Reject("You cannot sell for that branch");
      const code = saleCodeFor(p.id);
      const soldAt = safeDate(p.soldAt);
      const warnings: string[] = [];

      // Pieces from the rent stock: must exist; only free pieces change to sold
      const pieceIds = [...new Set(p.lines.flatMap((l) => (l.kind === "piece" ? [l.itemId] : [])))];
      if (pieceIds.length !== p.lines.filter((l) => l.kind === "piece").length) throw new Reject("The same piece is on this sale twice");
      const pieces = pieceIds.length ? await tx.select().from(schema.costumeItems).where(inArray(schema.costumeItems.id, pieceIds)).for("update") : [];
      if (pieces.length !== pieceIds.length) throw new Reject("Some pieces on this sale are not in the stock list");
      const free = pieces.filter((i) => i.status === "in_stock" || i.status === "damaged");
      const busy = pieces.filter((i) => !free.includes(i));
      if (busy.length) warnings.push(`Already marked ${busy.map((b) => `${b.code} (${b.status.replace("_", " ")})`).join(", ")} — check these pieces`);

      // Sale-only products: stock goes down even below zero (the counter already sold them)
      const productQty = new Map<string, number>();
      p.lines.forEach((l) => l.kind === "product" && productQty.set(l.productId, (productQty.get(l.productId) ?? 0) + l.qty));
      const prods = productQty.size ? await tx.select().from(schema.products).where(inArray(schema.products.id, [...productQty.keys()])).for("update") : [];
      if (prods.length !== productQty.size) throw new Reject("Some products on this sale no longer exist");
      const short = prods.filter((x) => x.stockQty < (productQty.get(x.id) ?? 0));
      if (short.length) warnings.push(`Stock went below zero for ${short.map((x) => x.name).join(", ")}`);

      const subtotalCents = p.lines.reduce((a, l) => a + l.qty * l.unitCents, 0);
      const discountCents = Math.min(subtotalCents, p.discountCents);
      const totalCents = subtotalCents - discountCents;
      const syncIssue = warnings.length ? warnings.join(". ").slice(0, 300) : null;
      await tx.insert(schema.sales).values({
        id: p.id,
        code,
        branchId: p.branchId,
        buyerName: p.buyerName?.trim() || null,
        buyerPhone: p.buyerPhone ? (normalizePhone(p.buyerPhone) ?? p.buyerPhone.slice(0, 20)) : null,
        subtotalCents,
        discountCents,
        totalCents,
        method: p.method,
        note: p.note?.trim() || null,
        soldAt,
        createdBy: user.id,
        syncIssue,
      });
      await tx.insert(schema.saleLines).values(
        p.lines.map((l) => ({
          saleId: p.id,
          kind: l.kind,
          itemId: l.kind === "piece" ? l.itemId : null,
          productId: l.kind === "product" ? l.productId : null,
          description: l.description,
          qty: l.qty,
          unitCents: l.unitCents,
          lineCents: l.qty * l.unitCents,
        })),
      );
      if (free.length) {
        const ids = free.map((i) => i.id);
        await tx.update(schema.costumeItems).set({ status: "sold", updatedAt: new Date() }).where(inArray(schema.costumeItems.id, ids));
        await tx.insert(schema.itemMovements).values(ids.map((itemId) => ({ itemId, type: "sold" as const, userId: user.id, at: soldAt, note: `Sold on ${code}` })));
      }
      for (const [productId, qty] of productQty) {
        await tx.update(schema.products).set({ stockQty: sql`${schema.products.stockQty} - ${qty}`, updatedAt: new Date() }).where(eq(schema.products.id, productId));
        await tx.insert(schema.productMoves).values({ productId, type: "sold", qty: -qty, branchId: p.branchId, saleId: p.id, userId: user.id, at: soldAt });
      }
      if (totalCents > 0) {
        await recordIncome(tx, {
          entryDate: todayLK(soldAt),
          branchId: p.branchId,
          source: "pos_sale",
          description: `Sale ${code}${p.buyerName?.trim() ? ` · ${p.buyerName.trim()}` : ""} · ${p.lines.length} line${p.lines.length > 1 ? "s" : ""}`,
          amountCents: totalCents,
          method: p.method,
          refType: "sale",
          refId: p.id,
          createdBy: user.id,
        });
      }
      await tx.insert(schema.auditLog).values({ userId: user.id, system: "pos", action: "sale_made", entity: "sale", entityId: p.id, branchId: p.branchId, details: { code, totalCents, discountCents, lines: p.lines.length, pieces: pieceIds.length, device: op.deviceId } });
      return syncIssue;
    }

    case "rental.return": {
      const p = op.payload;
      const rental = await tx.query.rentals.findFirst({ where: eq(schema.rentals.id, p.rentalId) });
      if (!rental) throw new Reject("Bill not found");
      if (!inScope(user, rental.branchId)) throw new Reject("This bill belongs to another branch");
      if (rental.status === "settled") throw new Reject("This bill is already settled");
      const lines = await tx.select().from(schema.rentalItems).where(eq(schema.rentalItems.rentalId, p.rentalId));
      const at = safeDate(p.returnedAt);
      const done: string[] = [];
      for (const it of p.items) {
        const line = lines.find((l) => l.itemId === it.itemId);
        if (!line) throw new Reject("A returned piece is not on this bill");
        if (line.returnedAt) continue;
        await tx
          .update(schema.rentalItems)
          .set({ returnedAt: at, returnedBy: user.id, damageCents: it.damageCents, damageNote: it.damageNote?.trim() || null })
          .where(and(eq(schema.rentalItems.rentalId, p.rentalId), eq(schema.rentalItems.itemId, it.itemId)));
        // Only move the piece back if it is still out on this bill (not re-issued since)
        const repair = it.needsRepair || false;
        await tx
          .update(schema.costumeItems)
          .set({ status: repair ? "damaged" : "in_stock", updatedAt: new Date() })
          .where(
            and(
              eq(schema.costumeItems.id, it.itemId),
              inArray(schema.costumeItems.status, ["rented", "lost"]),
              sql`not exists (select 1 from rental_items ri where ri.item_id = ${it.itemId} and ri.rental_id <> ${p.rentalId} and ri.returned_at is null and ri.missing = false)`,
            ),
          );
        await tx.insert(schema.itemMovements).values({ itemId: it.itemId, type: "return_in", rentalId: p.rentalId, userId: user.id, at, note: it.damageCents ? `Damage Rs. ${it.damageCents / 100}${it.damageNote ? ` — ${it.damageNote}` : ""}` : null });
        if (repair) await tx.insert(schema.itemMovements).values({ itemId: it.itemId, type: "damaged", rentalId: p.rentalId, userId: user.id, at, note: it.damageNote ?? null });
        done.push(it.itemId);
      }
      const stillOut = lines.filter((l) => !l.returnedAt && !done.includes(l.itemId)).length;
      await tx.update(schema.rentals).set({ status: stillOut ? "open" : "returned", updatedAt: new Date() }).where(eq(schema.rentals.id, p.rentalId));
      if (done.length) await audit("items_returned", p.rentalId, rental.branchId, { bill: rental.billCode, pieces: done.length, stillOut });
      return null;
    }

    case "rental.settle": {
      const p = op.payload;
      const rental = await tx.query.rentals.findFirst({ where: eq(schema.rentals.id, p.rentalId) });
      if (!rental) throw new Reject("Bill not found");
      if (!inScope(user, rental.branchId)) throw new Reject("This bill belongs to another branch");
      if (rental.status === "settled") return null;
      const lines = await tx
        .select({ l: schema.rentalItems, cost: schema.costumeItems.costCents, value: schema.costumeParts.valueCents, code: schema.costumeItems.code })
        .from(schema.rentalItems)
        .innerJoin(schema.costumeItems, eq(schema.rentalItems.itemId, schema.costumeItems.id))
        .innerJoin(schema.costumeParts, eq(schema.costumeItems.partId, schema.costumeParts.id))
        .where(eq(schema.rentalItems.rentalId, p.rentalId));
      const missing = lines.filter((x) => !x.l.returnedAt);
      const damageCents = lines.reduce((a, x) => a + x.l.damageCents, 0);
      const missingCents = missing.reduce((a, x) => a + (x.value || x.cost), 0);
      const settlement = { depositCents: rental.depositCents, damageCents, missingCents, missingItemIds: missing.map((m) => m.l.itemId), refundCents: rental.depositCents - damageCents - missingCents };
      const at = safeDate(p.settledAt);
      if (missing.length) {
        const ids = missing.map((m) => m.l.itemId);
        await tx.update(schema.rentalItems).set({ missing: true }).where(and(eq(schema.rentalItems.rentalId, p.rentalId), inArray(schema.rentalItems.itemId, ids), isNull(schema.rentalItems.returnedAt)));
        // A piece that is also out on another open bill (double issue) stays "rented"
        await tx
          .update(schema.costumeItems)
          .set({ status: "lost", updatedAt: new Date() })
          .where(
            and(
              inArray(schema.costumeItems.id, ids),
              eq(schema.costumeItems.status, "rented"),
              sql`not exists (select 1 from rental_items ri where ri.item_id = ${schema.costumeItems.id} and ri.rental_id <> ${p.rentalId} and ri.returned_at is null and ri.missing = false)`,
            ),
          );
        await tx.insert(schema.itemMovements).values(ids.map((itemId) => ({ itemId, type: "lost" as const, rentalId: p.rentalId, userId: user.id, at, note: `Charged on settlement of ${rental.billCode}` })));
      }
      await tx.update(schema.rentals).set({ status: "settled", settlement, settledAt: at, updatedAt: new Date() }).where(eq(schema.rentals.id, p.rentalId));
      const charged = damageCents + missingCents;
      if (charged > 0) {
        await recordIncome(tx, {
          entryDate: todayLK(at),
          branchId: rental.branchId,
          source: "pos_damage",
          description: `Damages ${rental.billCode}${missing.length ? ` · ${missing.length} missing (${missing.map((m) => m.code).join(", ")})` : ""}`,
          amountCents: charged,
          method: rental.method,
          refType: "settlement",
          refId: rental.id,
          createdBy: user.id,
        });
      }
      await audit("deposit_settled", p.rentalId, rental.branchId, { bill: rental.billCode, ...settlement });
      return null;
    }
  }
}
