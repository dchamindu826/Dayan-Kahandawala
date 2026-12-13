"use server";

import { revalidatePath } from "next/cache";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { db, schema } from "@/db";
import { assertPermission, audit } from "@/lib/auth";
import { parseAmount } from "@/lib/money";
import { notifyPos } from "@/lib/pos/server";

export type LResult = { ok?: boolean; error?: string } | undefined;
const fail = (error: string): LResult => ({ error });
async function done(userId: string, action: string, details: Record<string, unknown>): Promise<LResult> {
  await audit({ userId, system: "pos", action, details });
  await notifyPos();
  revalidatePath("/pos", "layout");
  return { ok: true };
}

export async function saveDiscount(_: LResult, fd: FormData): Promise<LResult> {
  const user = await assertPermission("pos.loyalty");
  const raw = Object.fromEntries(fd);
  const p = z
    .object({
      id: z.string().uuid().or(z.literal("")),
      name: z.string().trim().min(2, "Enter a name").max(80),
      cond: z.enum(schema.DISCOUNT_CONDS),
      kind: z.enum(["FIXED", "PCT"]),
      value: z.string(),
      param: z.string().optional(),
      sort: z.coerce.number().int().min(0).max(999).default(0),
    })
    .safeParse(raw);
  if (!p.success) return fail(p.error.issues[0].message);
  const d = p.data;
  let value: number;
  if (d.kind === "PCT") {
    value = Number(d.value);
    if (!Number.isInteger(value) || value < 1 || value > 100) return fail("Percent must be a whole number from 1 to 100");
  } else {
    const c = parseAmount(d.value);
    if (!c) return fail("Enter the discount amount in rupees");
    value = c;
  }
  let param: string | null = null;
  if (d.cond === "TIER") {
    if (!d.param || !(await db.query.loyaltyTiers.findFirst({ where: eq(schema.loyaltyTiers.id, d.param) }))) return fail("Pick the tier");
    param = d.param;
  }
  if (d.cond === "BIG") {
    const n = Number(d.param);
    if (!Number.isInteger(n) || n < 2) return fail("Enter the minimum number of pieces (2 or more)");
    param = String(n);
  }
  const values = { name: d.name, cond: d.cond, kind: d.kind, value, param, sort: d.sort, once: fd.get("once") === "on", active: fd.get("active") === "on", updatedAt: new Date() };
  if (d.id) await db.update(schema.loyaltyDiscounts).set(values).where(eq(schema.loyaltyDiscounts.id, d.id));
  else await db.insert(schema.loyaltyDiscounts).values(values);
  return done(user.id, d.id ? "discount_updated" : "discount_created", values);
}

export async function deleteDiscount(_: LResult, fd: FormData): Promise<LResult> {
  const user = await assertPermission("pos.loyalty");
  const id = String(fd.get("id") || "");
  const row = await db.query.loyaltyDiscounts.findFirst({ where: eq(schema.loyaltyDiscounts.id, id) });
  if (!row) return fail("Not found");
  // Past bills keep their own copy of the discount name and amount
  await db.delete(schema.loyaltyDiscounts).where(eq(schema.loyaltyDiscounts.id, id));
  return done(user.id, "discount_deleted", { name: row.name });
}

export async function saveRules(_: LResult, fd: FormData): Promise<LResult> {
  const user = await assertPermission("pos.loyalty");
  const rules = schema.POINT_RULES.map((type) => ({ type, points: Number(fd.get(`${type}:points`)), active: fd.get(`${type}:active`) === "on" }));
  if (rules.some((r) => !Number.isInteger(r.points) || r.points < 0 || r.points > 10000)) return fail("Points must be whole numbers from 0 to 10,000");
  for (const r of rules) {
    await db.insert(schema.loyaltyRules).values(r).onConflictDoUpdate({ target: schema.loyaltyRules.type, set: { points: r.points, active: r.active, updatedAt: new Date() } });
  }
  return done(user.id, "point_rules_updated", { rules });
}

export async function saveTier(_: LResult, fd: FormData): Promise<LResult> {
  const user = await assertPermission("pos.loyalty");
  const p = z
    .object({ id: z.string().uuid().or(z.literal("")), name: z.string().trim().min(2, "Enter a name").max(40), minPoints: z.coerce.number().int().min(0, "Points from 0").max(1_000_000), benefit: z.string().trim().max(160).optional() })
    .safeParse(Object.fromEntries(fd));
  if (!p.success) return fail(p.error.issues[0].message);
  const { id, ...v } = p.data;
  const values = { ...v, benefit: v.benefit || null, updatedAt: new Date() };
  if (id) await db.update(schema.loyaltyTiers).set(values).where(eq(schema.loyaltyTiers.id, id));
  else await db.insert(schema.loyaltyTiers).values(values);
  return done(user.id, id ? "tier_updated" : "tier_created", values);
}

export async function deleteTier(_: LResult, fd: FormData): Promise<LResult> {
  const user = await assertPermission("pos.loyalty");
  const id = String(fd.get("id") || "");
  const used = await db.query.loyaltyDiscounts.findFirst({ where: eq(schema.loyaltyDiscounts.param, id) });
  if (used) return fail(`The discount “${used.name}” uses this tier. Change it first.`);
  const row = await db.query.loyaltyTiers.findFirst({ where: eq(schema.loyaltyTiers.id, id) });
  if (!row) return fail("Not found");
  await db.delete(schema.loyaltyTiers).where(eq(schema.loyaltyTiers.id, id));
  return done(user.id, "tier_deleted", { name: row.name });
}
