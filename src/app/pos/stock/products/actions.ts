"use server";

import { revalidatePath } from "next/cache";
import { eq, sql } from "drizzle-orm";
import { z } from "zod";
import { db, schema } from "@/db";
import { assertPermission } from "@/lib/auth";
import { parseAmount } from "@/lib/money";
import { notifyPos } from "@/lib/pos/server";

export type ProductResult = { ok?: boolean; error?: string } | undefined;
const fail = (error: string): ProductResult => ({ error });
const done = async (): Promise<ProductResult> => {
  await notifyPos();
  revalidatePath("/pos", "layout");
  return { ok: true };
};
const amount = (label: string, required = false) =>
  z
    .string()
    .optional()
    .transform((v, ctx) => {
      if (!v || !v.trim()) {
        if (required) {
          ctx.addIssue({ code: "custom", message: `Enter the ${label}` });
          return z.NEVER;
        }
        return 0;
      }
      const c = parseAmount(v);
      if (c === null) {
        ctx.addIssue({ code: "custom", message: `${label}: enter an amount like 2500` });
        return z.NEVER;
      }
      return c;
    });

const productIn = z.object({
  id: z.string().uuid().or(z.literal("")).optional().transform((v) => v || null),
  name: z.string().trim().min(2, "Enter the product name").max(120),
  code: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^([A-Z0-9-]{2,40})?$/, "Code: letters, numbers and - only")
    .optional()
    .transform((v) => v || null),
  price: amount("selling price", true),
  cost: amount("cost"),
  lowAt: z.coerce.number().int().min(0).max(100000).default(0),
  openingQty: z.coerce.number().int().min(0).max(100000).default(0),
  active: z.string().optional().transform((v) => v !== "off"),
  note: z.string().trim().max(200).optional().transform((v) => v || null),
});

export async function saveProduct(_: ProductResult, fd: FormData): Promise<ProductResult> {
  const user = await assertPermission("pos.stock");
  const p = productIn.safeParse(Object.fromEntries(fd));
  if (!p.success) return fail(p.error.issues[0].message);
  const v = p.data;
  if (v.price <= 0) return fail("The selling price must be more than zero");
  try {
    await db.transaction(async (tx) => {
      if (v.id) {
        const cur = await tx.query.products.findFirst({ where: eq(schema.products.id, v.id) });
        if (!cur) throw new Error("Product not found");
        await tx
          .update(schema.products)
          .set({ name: v.name, code: v.code ?? cur.code, priceCents: v.price, costCents: v.cost, lowAt: v.lowAt, active: v.active, note: v.note, updatedAt: new Date() })
          .where(eq(schema.products.id, v.id));
        await tx.insert(schema.auditLog).values({ userId: user.id, system: "pos", action: "product_saved", entity: "product", entityId: v.id, details: { name: v.name, priceCents: v.price, active: v.active } });
        return;
      }
      const code = v.code ?? `PR${String((await tx.execute<{ n: number }>(sql`select count(*)::int + 1 as n from products`)).rows[0].n).padStart(4, "0")}`;
      const [row] = await tx
        .insert(schema.products)
        .values({ name: v.name, code, priceCents: v.price, costCents: v.cost, lowAt: v.lowAt, active: v.active, note: v.note, stockQty: v.openingQty })
        .returning({ id: schema.products.id });
      if (v.openingQty) await tx.insert(schema.productMoves).values({ productId: row.id, type: "stock_in", qty: v.openingQty, userId: user.id, note: "Opening stock" });
      await tx.insert(schema.auditLog).values({ userId: user.id, system: "pos", action: "product_added", entity: "product", entityId: row.id, details: { name: v.name, code, priceCents: v.price, qty: v.openingQty } });
    });
  } catch (e) {
    const msg = e instanceof Error ? e.message : "";
    if (/products_code_unique|duplicate key/.test(msg) || (e as { cause?: { code?: string } })?.cause?.code === "23505") return fail("Another product already uses that code");
    if (msg === "Product not found") return fail(msg);
    throw e;
  }
  return done();
}

/** Stock in (more arrived) or a correction after a count. */
export async function moveProductStock(_: ProductResult, fd: FormData): Promise<ProductResult> {
  const user = await assertPermission("pos.stock");
  const p = z
    .object({
      id: z.string().uuid(),
      type: z.enum(["stock_in", "adjust"]),
      qty: z.coerce.number().int().min(-100000).max(100000),
      note: z.string().trim().max(200).optional().transform((v) => v || null),
    })
    .safeParse(Object.fromEntries(fd));
  if (!p.success) return fail("Enter a whole number");
  const v = p.data;
  if (v.qty === 0) return fail("Enter how many");
  if (v.type === "stock_in" && v.qty < 0) return fail("Stock in must be a positive number. Use Correct count to take some off.");
  if (v.type === "adjust" && !v.note) return fail("Say why the count changed (e.g. counted 12, 2 broken)");
  const cur = await db.query.products.findFirst({ where: eq(schema.products.id, v.id) });
  if (!cur) return fail("Product not found");
  await db.transaction(async (tx) => {
    await tx.update(schema.products).set({ stockQty: sql`${schema.products.stockQty} + ${v.qty}`, updatedAt: new Date() }).where(eq(schema.products.id, v.id));
    await tx.insert(schema.productMoves).values({ productId: v.id, type: v.type, qty: v.qty, userId: user.id, note: v.note });
    await tx.insert(schema.auditLog).values({ userId: user.id, system: "pos", action: `product_${v.type}`, entity: "product", entityId: v.id, details: { name: cur.name, qty: v.qty, before: cur.stockQty, note: v.note } });
  });
  return done();
}
