"use server";

import { revalidatePath } from "next/cache";
import { and, eq, isNull, sql } from "drizzle-orm";
import { z } from "zod";
import { db, schema } from "@/db";
import { assertPermission, audit, type SessionUser } from "@/lib/auth";
import { branchScope } from "@/lib/ledger";
import { isDate, parseAmount, todayLK } from "@/lib/money";
import type { FormResult } from "./actions";

const fail = (error: string): FormResult => ({ error });

async function checkBranch(user: SessionUser, raw: FormDataEntryValue | null): Promise<{ branchId: string | null } | { error: string }> {
  const branchId = raw ? String(raw) : "";
  const [{ n }] = await db.select({ n: sql<number>`count(*)::int` }).from(schema.branches);
  if (!branchId) return n > 0 ? { error: "Pick a branch" } : { branchId: null };
  const scope = branchScope(user);
  if (scope && !scope.includes(branchId)) return { error: "You cannot add entries for that branch" };
  const exists = await db.query.branches.findFirst({ where: eq(schema.branches.id, branchId) });
  return exists ? { branchId } : { error: "Pick a branch" };
}

function checkDate(raw: FormDataEntryValue | null): string | { error: string } {
  const d = String(raw || "");
  if (!isDate(d)) return { error: "Pick a date" };
  if (d > todayLK()) return { error: "The date cannot be in the future" };
  return d;
}

const method = z.enum(schema.PAYMENT_METHODS, { message: "Pick how it was paid" });

export async function addIncome(_: FormResult, fd: FormData): Promise<FormResult> {
  const user = await assertPermission("admin.income");
  const date = checkDate(fd.get("entryDate"));
  if (typeof date !== "string") return fail(date.error);
  const br = await checkBranch(user, fd.get("branchId"));
  if ("error" in br) return fail(br.error);
  const description = String(fd.get("description") || "").trim();
  if (description.length < 2) return fail("Say what this income is for");
  const amountCents = parseAmount(String(fd.get("amount") || ""));
  if (!amountCents) return fail("Enter an amount, e.g. 2500 or 2,500.50");
  const m = method.safeParse(fd.get("method"));
  if (!m.success) return fail(m.error.issues[0].message);

  const [row] = await db
    .insert(schema.incomeEntries)
    .values({ entryDate: date, branchId: br.branchId, source: "manual", description: description.slice(0, 200), amountCents, method: m.data, createdBy: user.id })
    .returning({ id: schema.incomeEntries.id });
  await audit({ userId: user.id, system: "admin", action: "income_added", entity: "income", entityId: row.id, branchId: br.branchId, details: { description, amountCents, date } });
  revalidatePath("/admin", "layout");
  return { ok: true };
}

export async function addExpense(_: FormResult, fd: FormData): Promise<FormResult> {
  const user = await assertPermission("admin.expenses");
  const date = checkDate(fd.get("entryDate"));
  if (typeof date !== "string") return fail(date.error);
  const br = await checkBranch(user, fd.get("branchId"));
  if ("error" in br) return fail(br.error);
  const category = String(fd.get("category") || "").trim();
  if (category.length < 2) return fail("Pick or type a category");
  const amountCents = parseAmount(String(fd.get("amount") || ""));
  if (!amountCents) return fail("Enter an amount, e.g. 2500 or 2,500.50");
  const m = method.safeParse(fd.get("method"));
  if (!m.success) return fail(m.error.issues[0].message);
  const paidTo = String(fd.get("paidTo") || "").trim().slice(0, 120) || null;
  const description = String(fd.get("description") || "").trim().slice(0, 200) || null;

  const [row] = await db
    .insert(schema.expenses)
    .values({ entryDate: date, branchId: br.branchId, category: category.slice(0, 60), paidTo, description, amountCents, method: m.data, createdBy: user.id })
    .returning({ id: schema.expenses.id });
  await audit({ userId: user.id, system: "admin", action: "expense_added", entity: "expense", entityId: row.id, branchId: br.branchId, details: { category, paidTo, amountCents, date } });
  revalidatePath("/admin", "layout");
  return { ok: true };
}

export async function voidEntry(_: FormResult, fd: FormData): Promise<FormResult> {
  const kind = fd.get("kind") === "expense" ? "expense" : "income";
  const user = await assertPermission(kind === "expense" ? "admin.expenses" : "admin.income");
  const id = String(fd.get("id") || "");
  const reason = String(fd.get("reason") || "").trim();
  if (reason.length < 3) return fail("Give a short reason (kept in the audit trail)");
  const table = kind === "expense" ? schema.expenses : schema.incomeEntries;

  const [entry] = await db.select().from(table).where(and(eq(table.id, id), isNull(table.voidedAt)));
  if (!entry) return fail("Entry not found or already voided");
  if (kind === "income" && "source" in entry && entry.source !== "manual") {
    return fail("This income came from the POS or the Class dashboard. Cancel it there so both stay in step.");
  }
  const scope = branchScope(user);
  if (scope && (!entry.branchId || !scope.includes(entry.branchId))) return fail("You cannot change entries for that branch");

  await db.update(table).set({ voidedAt: new Date(), voidedBy: user.id, voidReason: reason.slice(0, 200), updatedAt: new Date() }).where(eq(table.id, id));
  await audit({ userId: user.id, system: "admin", action: `${kind}_voided`, entity: kind, entityId: id, branchId: entry.branchId, details: { reason, amountCents: entry.amountCents } });
  revalidatePath("/admin", "layout");
  return { ok: true };
}
