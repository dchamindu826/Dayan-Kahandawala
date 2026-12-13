import "server-only";
import { and, eq, gt, inArray, isNull, sql } from "drizzle-orm";
import { Client } from "pg";
import { z } from "zod";
import { db, schema } from "@/db";
import type { SessionUser } from "@/lib/auth";
import { recordIncome } from "@/lib/ledger";
import { normalizePhone } from "@/lib/phone";
import { billCodeFor, DEFAULT_DISCOUNTS, DEFAULT_RULES, DEFAULT_TIERS, normNic, todayLK, validNic } from "./rules";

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
export async function notifyPos(tx?: Tx) {
  await (tx ?? db).execute(sql`select pg_notify('pos_changed', ${String(Date.now())})`);
}

type Listener = () => void;
const g = globalThis as unknown as { posListeners?: Set<Listener>; posPg?: Promise<Client> };
g.posListeners ??= new Set();

export function onPosChange(fn: Listener) {
  g.posListeners!.add(fn);
  g.posPg ??= (async () => {
    const c = new Client({ connectionString: process.env.DATABASE_URL });
    await c.connect();
    await c.query("LISTEN pos_changed");
    c.on("notification", () => g.posListeners!.forEach((l) => l()));
    c.on("error", () => {
      g.posPg = undefined;
    });
    return c;
  })();
  return () => g.posListeners!.delete(fn);
}

// ---------------------------------------------------------------- pull
/** Everything the counter needs, or only what changed since `since` (ISO time). */
export async function pull(since: string | null) {
  await ensurePosDefaults();
  // Small overlap so a change committed in the same instant is never missed; the device merges by id
  const after = since ? new Date(Date.parse(since) - 5000) : new Date(0);
  const changed = <T extends { updatedAt: unknown }>(t: T) => gt(t.updatedAt as never, after);
  const serverTime = new Date().toISOString();

  const [categories, sets, parts, items, customers, rentals, discounts, rules, tiers, branches] = await Promise.all([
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
  ]);
  const lines = rentals.length
    ? await db.select().from(schema.rentalItems).where(inArray(schema.rentalItems.rentalId, rentals.map((r) => r.id)))
    : [];
  const byRental = new Map<string, typeof lines>();
  lines.forEach((l) => byRental.set(l.rentalId, [...(byRental.get(l.rentalId) ?? []), l]));

  return {
    serverTime,
    full: !since,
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
  };
}
export type PullResult = Awaited<ReturnType<typeof pull>>;

// ---------------------------------------------------------------- push (apply device ops)
const money = z.number().int().min(0).max(1e11);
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
]);

export type DeviceOp = { id: string; deviceId: string; madeAt: string } & z.infer<typeof opSchema>;
export type OpResult = { id: string; status: "applied" | "warning" | "rejected"; message?: string };

const PERM: Record<DeviceOp["type"], string[]> = {
  "rental.issue": ["pos.punch_out"],
  "rental.return": ["pos.punch_in"],
  "rental.settle": ["pos.punch_in"],
  "customer.save": ["pos.customers", "pos.punch_out"],
};

class Reject extends Error {}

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

    case "rental.return": {
      const p = op.payload;
      const rental = await tx.query.rentals.findFirst({ where: eq(schema.rentals.id, p.rentalId) });
      if (!rental) throw new Reject("Bill not found");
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
