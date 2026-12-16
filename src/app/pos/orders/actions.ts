"use server";

import { revalidatePath } from "next/cache";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { db, schema } from "@/db";
import { assertPermission } from "@/lib/auth";
import type { SessionUser } from "@/lib/auth";
import { branchScope, recordIncome } from "@/lib/ledger";
import { parseAmount, todayLK } from "@/lib/money";
import { normalizePhone } from "@/lib/phone";
import { normNic, validNic } from "@/lib/pos/rules";
import { orderCodeFor, orderMoney } from "@/lib/pos/orders";

export type OrderResult = { ok?: boolean; error?: string; id?: string } | undefined;
type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];
class Stop extends Error {}

const amount = (label: string) =>
  z
    .string()
    .optional()
    .transform((v, ctx) => {
      if (!v || !v.trim()) return 0;
      const c = parseAmount(v);
      if (c === null || c < 0) {
        ctx.addIssue({ code: "custom", message: `${label}: enter an amount like 2500` });
        return z.NEVER;
      }
      return c;
    });
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Pick a date");
const optDay = day.or(z.literal("")).optional().transform((v) => v || null);
const method = z.enum(schema.PAYMENT_METHODS).default("cash");

const refresh = (id?: string) => {
  revalidatePath("/pos", "layout");
  return { ok: true, id } as OrderResult;
};

async function pay(tx: Tx, user: SessionUser, o: typeof schema.orders.$inferSelect, kind: (typeof schema.ORDER_PAY_KINDS)[number], amountCents: number, m: (typeof schema.PAYMENT_METHODS)[number], note: string | null) {
  if (!amountCents) return;
  const [p] = await tx.insert(schema.orderPayments).values({ orderId: o.id, kind, amountCents, method: m, note, userId: user.id }).returning({ id: schema.orderPayments.id });
  // advance, balance and damage are income; a refund of paid money is negative income. Deposits are held, not income.
  const sign = kind === "refund" ? -1 : kind === "deposit" ? 0 : 1;
  if (sign) {
    const what = { advance: "Advance", balance: "Balance", damage: "Damage charge", refund: "Refund" }[kind as "advance"];
    await recordIncome(tx, {
      entryDate: todayLK(),
      branchId: o.branchId,
      source: kind === "damage" ? "pos_damage" : "pos_order",
      description: `${what} · order ${o.code} · ${o.buyerName}`.slice(0, 200),
      amountCents: sign * amountCents,
      method: m,
      refType: "order_payment",
      refId: p.id,
      createdBy: user.id,
    });
  }
}

async function load(tx: Tx, user: SessionUser, id: string) {
  const [o] = await tx.select().from(schema.orders).where(eq(schema.orders.id, id)).for("update");
  if (!o) throw new Stop("Order not found");
  const scope = branchScope(user);
  if (scope && o.branchId && !scope.includes(o.branchId)) throw new Stop("This order belongs to another branch");
  const pays = await tx.select().from(schema.orderPayments).where(eq(schema.orderPayments.orderId, id));
  return { o, m: orderMoney(o, pays) };
}

const log = (tx: Tx, user: SessionUser, o: { id: string; code: string; branchId: string | null }, action: string, details: Record<string, unknown>) =>
  tx.insert(schema.auditLog).values({ userId: user.id, system: "pos", action, entity: "order", entityId: o.id, branchId: o.branchId, details: { code: o.code, ...details } });

async function run(fn: () => Promise<OrderResult>): Promise<OrderResult> {
  try {
    return await fn();
  } catch (e) {
    if (e instanceof Stop) return { error: e.message };
    throw e;
  }
}

// ---------------------------------------------------------------- new order
const lineIn = z.object({ description: z.string().trim().min(2, "Describe every item").max(160), qty: z.coerce.number().int().min(1, "Quantity must be 1 or more").max(1000), unitCents: z.number().int().min(0).max(1e11) });

export async function createOrder(_: OrderResult, fd: FormData): Promise<OrderResult> {
  const user = await assertPermission("pos.orders");
  const descs = fd.getAll("lineDescription").map(String);
  const qtys = fd.getAll("lineQty").map(String);
  const prices = fd.getAll("linePrice").map(String);
  const rawLines = descs
    .map((description, i) => ({ description, qty: qtys[i], price: prices[i] }))
    .filter((l) => l.description.trim() || (l.price ?? "").trim());
  if (!rawLines.length) return { error: "Add at least one item to make" };
  if (rawLines.length > 30) return { error: "Up to 30 items on one order" };
  const lines: z.infer<typeof lineIn>[] = [];
  for (const l of rawLines) {
    const unitCents = parseAmount(l.price || "0");
    if (unitCents === null || unitCents < 0) return { error: `Price for "${l.description}": enter an amount like 2500` };
    const p = lineIn.safeParse({ description: l.description, qty: l.qty || "1", unitCents });
    if (!p.success) return { error: p.error.issues[0].message };
    lines.push(p.data);
  }
  const p = z
    .object({
      kind: z.enum(schema.ORDER_KINDS),
      branchId: z.string().uuid().or(z.literal("")).optional().transform((v) => v || null),
      buyerName: z.string().trim().min(2, "Enter the customer's name").max(120),
      buyerPhone: z.string().trim().max(20).optional(),
      buyerNic: z.string().trim().max(12).optional(),
      readyBy: day,
      eventDate: optDay,
      returnBy: optDay,
      deposit: amount("Deposit"),
      advance: amount("Advance"),
      method,
      note: z.string().trim().max(500).optional().transform((v) => v || null),
    })
    .safeParse(Object.fromEntries(fd));
  if (!p.success) return { error: p.error.issues[0].message };
  const v = p.data;
  const phone = v.buyerPhone ? normalizePhone(v.buyerPhone) : null;
  if (v.buyerPhone && !phone) return { error: "Enter a valid mobile number, or leave it empty" };
  const nic = v.buyerNic ? normNic(v.buyerNic) : null;
  if (nic && !validNic(nic)) return { error: "Enter a valid NIC number, or leave it empty" };
  if (v.kind === "rent" && !nic) return { error: "Rent orders need the customer's NIC number" };
  if (v.kind === "rent" && !v.returnBy) return { error: "Pick the date it must come back" };
  if (v.returnBy && v.returnBy < v.readyBy) return { error: "The return date is before the ready date" };
  const scope = branchScope(user);
  if (scope && v.branchId && !scope.includes(v.branchId)) return { error: "You cannot take orders for that branch" };
  const branchId = v.branchId ?? (scope?.length === 1 ? scope[0] : null);
  const totalCents = lines.reduce((a, l) => a + l.qty * l.unitCents, 0);
  if (totalCents <= 0) return { error: "Enter the price of the work" };
  if (v.advance > totalCents) return { error: "The advance is more than the order total" };

  const id = crypto.randomUUID();
  await db.transaction(async (tx) => {
    const [o] = await tx
      .insert(schema.orders)
      .values({
        id,
        code: orderCodeFor(id),
        branchId,
        kind: v.kind,
        buyerName: v.buyerName,
        buyerPhone: phone,
        buyerNic: nic,
        lines,
        totalCents,
        depositCents: v.kind === "rent" ? v.deposit : 0,
        readyBy: v.readyBy,
        eventDate: v.eventDate,
        returnBy: v.kind === "rent" ? v.returnBy : null,
        note: v.note,
        createdBy: user.id,
      })
      .returning();
    await pay(tx, user, o, "advance", v.advance, v.method, null);
    await log(tx, user, o, "order_created", { kind: v.kind, totalCents, advance: v.advance, items: lines.length });
  });
  return refresh(id);
}

// ---------------------------------------------------------------- work steps
export async function setOrderStep(_: OrderResult, fd: FormData): Promise<OrderResult> {
  const user = await assertPermission("pos.orders");
  const p = z.object({ id: z.string().uuid(), to: z.enum(["ordered", "making", "ready"]), makerNote: z.string().trim().max(500).optional() }).safeParse(Object.fromEntries(fd));
  if (!p.success) return { error: "Pick a step" };
  return run(() =>
    db.transaction(async (tx) => {
      const { o } = await load(tx, user, p.data.id);
      if (!["ordered", "making", "ready"].includes(o.status)) throw new Stop("This order has already gone to the customer");
      await tx
        .update(schema.orders)
        .set({ status: p.data.to, makerNote: p.data.makerNote === undefined ? o.makerNote : p.data.makerNote || null, updatedAt: new Date() })
        .where(eq(schema.orders.id, o.id));
      await log(tx, user, o, "order_step", { from: o.status, to: p.data.to });
      return refresh(o.id);
    }),
  );
}

export async function addOrderPayment(_: OrderResult, fd: FormData): Promise<OrderResult> {
  const user = await assertPermission("pos.orders");
  const p = z.object({ id: z.string().uuid(), amount: amount("Amount"), method, note: z.string().trim().max(200).optional() }).safeParse(Object.fromEntries(fd));
  if (!p.success) return { error: p.error.issues[0].message };
  if (!p.data.amount) return { error: "Enter the amount" };
  return run(() =>
    db.transaction(async (tx) => {
      const { o, m } = await load(tx, user, p.data.id);
      if (o.status === "cancelled") throw new Stop("This order is cancelled");
      if (p.data.amount > m.dueCents) throw new Stop(`Only ${m.dueCents / 100} is still due`);
      const kind = o.status === "delivered" || o.status === "returned" || o.status === "closed" ? "balance" : "advance";
      await pay(tx, user, o, kind, p.data.amount, p.data.method, p.data.note || null);
      const left = m.dueCents - p.data.amount;
      const close = left === 0 && (o.status === "returned" || (o.status === "delivered" && o.kind === "sell"));
      await tx.update(schema.orders).set({ status: close ? "closed" : o.status, closedAt: close ? new Date() : o.closedAt, updatedAt: new Date() }).where(eq(schema.orders.id, o.id));
      await log(tx, user, o, "order_paid", { kind, amountCents: p.data.amount, left });
      return refresh(o.id);
    }),
  );
}

// ---------------------------------------------------------------- hand over
export async function deliverOrder(_: OrderResult, fd: FormData): Promise<OrderResult> {
  const user = await assertPermission("pos.orders");
  const p = z.object({ id: z.string().uuid(), balance: amount("Balance"), deposit: amount("Deposit"), method, allowOwed: z.string().optional() }).safeParse(Object.fromEntries(fd));
  if (!p.success) return { error: p.error.issues[0].message };
  const v = p.data;
  return run(() =>
    db.transaction(async (tx) => {
      const { o, m } = await load(tx, user, v.id);
      if (!["ordered", "making", "ready"].includes(o.status)) throw new Stop("This order is not waiting to be handed over");
      if (v.balance > m.dueCents) throw new Stop(`The balance due is only ${m.dueCents / 100}`);
      const owed = m.dueCents - v.balance;
      if (owed > 0 && v.allowOwed !== "yes") throw new Stop(`${owed / 100} is still due. Collect it, or tick "Let them pay the rest later".`);
      if (o.kind === "rent" && v.deposit < m.depositDueCents && v.allowOwed !== "yes") throw new Stop(`Take the deposit of ${m.depositDueCents / 100} first`);
      await pay(tx, user, o, "balance", v.balance, v.method, null);
      if (o.kind === "rent") await pay(tx, user, o, "deposit", v.deposit, v.method, null);
      const close = o.kind === "sell" && owed === 0;
      const now = new Date();
      await tx.update(schema.orders).set({ status: close ? "closed" : "delivered", deliveredAt: now, closedAt: close ? now : null, updatedAt: now }).where(eq(schema.orders.id, o.id));
      await log(tx, user, o, "order_delivered", { balance: v.balance, deposit: v.deposit, owed });
      return refresh(o.id);
    }),
  );
}

/** Rent orders: it came back. Damage is taken from the deposit; the rest goes back. */
export async function returnOrder(_: OrderResult, fd: FormData): Promise<OrderResult> {
  const user = await assertPermission("pos.orders");
  const p = z
    .object({ id: z.string().uuid(), damage: amount("Damage"), damageNote: z.string().trim().max(200).optional(), method })
    .safeParse(Object.fromEntries(fd));
  if (!p.success) return { error: p.error.issues[0].message };
  const v = p.data;
  if (v.damage > 0 && !v.damageNote) return { error: "Write what is damaged" };
  return run(() =>
    db.transaction(async (tx) => {
      const { o, m } = await load(tx, user, v.id);
      if (o.kind !== "rent" || o.status !== "delivered") throw new Stop("Only a rent order that is with the customer can come back");
      // Release the held deposit, then charge the damage as income
      if (m.depositHeldCents) await pay(tx, user, o, "deposit", -m.depositHeldCents, v.method, "Deposit released on return");
      await pay(tx, user, o, "damage", v.damage, v.method, v.damageNote || null);
      const close = m.dueCents === 0;
      const now = new Date();
      await tx
        .update(schema.orders)
        .set({ status: close ? "closed" : "returned", returnedAt: now, closedAt: close ? now : null, damageCents: v.damage, damageNote: v.damageNote || null, updatedAt: now })
        .where(eq(schema.orders.id, o.id));
      await log(tx, user, o, "order_returned", { depositCents: m.depositHeldCents, damageCents: v.damage, refundCents: m.depositHeldCents - v.damage });
      return refresh(o.id);
    }),
  );
}

export async function cancelOrder(_: OrderResult, fd: FormData): Promise<OrderResult> {
  const user = await assertPermission("pos.orders");
  const p = z.object({ id: z.string().uuid(), reason: z.string().trim().min(3, "Say why").max(200), refund: amount("Refund"), method }).safeParse(Object.fromEntries(fd));
  if (!p.success) return { error: p.error.issues[0].message };
  const v = p.data;
  return run(() =>
    db.transaction(async (tx) => {
      const { o, m } = await load(tx, user, v.id);
      if (!["ordered", "making", "ready"].includes(o.status)) throw new Stop("Only an order not handed over yet can be cancelled");
      if (v.refund > m.paidCents) throw new Stop(`Only ${m.paidCents / 100} was paid`);
      await pay(tx, user, o, "refund", v.refund, v.method, v.reason);
      const now = new Date();
      await tx.update(schema.orders).set({ status: "cancelled", cancelledAt: now, cancelReason: v.reason, updatedAt: now }).where(eq(schema.orders.id, o.id));
      await log(tx, user, o, "order_cancelled", { reason: v.reason, refundCents: v.refund, keptCents: m.paidCents - v.refund });
      return refresh(o.id);
    }),
  );
}
