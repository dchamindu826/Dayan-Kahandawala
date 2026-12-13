import "server-only";
import { and, gte, inArray, isNull, lte, sql, type SQL } from "drizzle-orm";
import { db, schema } from "@/db";
import type { SessionUser } from "./auth";
import { buckets } from "./money";

type Db = typeof db;
type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];

/**
 * Called by POS and Classes (Phase 3/4) inside their own transaction, so every
 * rent, damage charge or class fee lands in the Admin income ledger once.
 * Same refType + refId twice (e.g. an offline device syncing again) is ignored.
 */
export async function recordIncome(
  tx: Tx | Db,
  e: {
    entryDate: string;
    branchId: string | null;
    source: (typeof schema.INCOME_SOURCES)[number];
    description: string;
    amountCents: number;
    method?: (typeof schema.PAYMENT_METHODS)[number];
    refType: string;
    refId: string;
    createdBy: string | null;
  },
) {
  await tx
    .insert(schema.incomeEntries)
    .values({ ...e, method: e.method ?? "cash" })
    .onConflictDoNothing({ target: [schema.incomeEntries.refType, schema.incomeEntries.refId] });
}

/** Branches a user may see. null = all branches. */
export function branchScope(user: SessionUser): string[] | null {
  return user.isSuperAdmin || user.branchIds.length === 0 ? null : user.branchIds;
}

/** The branch filter to apply: the picked branch (if allowed) or the user's own branches. */
export function branchFilter(user: SessionUser, picked?: string): { ids: string[] | null; picked: string | null } {
  const scope = branchScope(user);
  if (picked && (!scope || scope.includes(picked))) return { ids: [picked], picked };
  return { ids: scope, picked: null };
}

function where(table: typeof schema.incomeEntries | typeof schema.expenses, from: string, to: string, ids: string[] | null) {
  const parts: SQL[] = [gte(table.entryDate, from), lte(table.entryDate, to), isNull(table.voidedAt)];
  if (ids) parts.push(inArray(table.branchId, ids));
  return and(...parts)!;
}

export async function totals(from: string, to: string, ids: string[] | null) {
  const [[inc], [exp]] = await Promise.all([
    db.select({ c: sql<number>`coalesce(sum(${schema.incomeEntries.amountCents}),0)::bigint`.mapWith(Number), n: sql<number>`count(*)::int` }).from(schema.incomeEntries).where(where(schema.incomeEntries, from, to, ids)),
    db.select({ c: sql<number>`coalesce(sum(${schema.expenses.amountCents}),0)::bigint`.mapWith(Number), n: sql<number>`count(*)::int` }).from(schema.expenses).where(where(schema.expenses, from, to, ids)),
  ]);
  return { income: inc.c, incomeCount: inc.n, expenses: exp.c, expenseCount: exp.n, net: inc.c - exp.c };
}

export async function incomeBySource(from: string, to: string, ids: string[] | null) {
  return db
    .select({ key: schema.incomeEntries.source, c: sql<number>`sum(${schema.incomeEntries.amountCents})::bigint`.mapWith(Number), n: sql<number>`count(*)::int` })
    .from(schema.incomeEntries)
    .where(where(schema.incomeEntries, from, to, ids))
    .groupBy(schema.incomeEntries.source)
    .orderBy(sql`2 desc`);
}

export async function expensesByCategory(from: string, to: string, ids: string[] | null) {
  return db
    .select({ key: schema.expenses.category, c: sql<number>`sum(${schema.expenses.amountCents})::bigint`.mapWith(Number), n: sql<number>`count(*)::int` })
    .from(schema.expenses)
    .where(where(schema.expenses, from, to, ids))
    .groupBy(schema.expenses.category)
    .orderBy(sql`2 desc`);
}

export async function byBranch(from: string, to: string, ids: string[] | null) {
  const [inc, exp, branches] = await Promise.all([
    db.select({ b: schema.incomeEntries.branchId, c: sql<number>`sum(${schema.incomeEntries.amountCents})::bigint`.mapWith(Number) }).from(schema.incomeEntries).where(where(schema.incomeEntries, from, to, ids)).groupBy(schema.incomeEntries.branchId),
    db.select({ b: schema.expenses.branchId, c: sql<number>`sum(${schema.expenses.amountCents})::bigint`.mapWith(Number) }).from(schema.expenses).where(where(schema.expenses, from, to, ids)).groupBy(schema.expenses.branchId),
    db.select({ id: schema.branches.id, name: schema.branches.name }).from(schema.branches),
  ]);
  const name = new Map(branches.map((b) => [b.id, b.name]));
  const rows = new Map<string, { name: string; income: number; expenses: number }>();
  const row = (b: string | null) => {
    const k = b ?? "none";
    if (!rows.has(k)) rows.set(k, { name: b ? (name.get(b) ?? "—") : "No branch", income: 0, expenses: 0 });
    return rows.get(k)!;
  };
  inc.forEach((r) => (row(r.b).income += r.c));
  exp.forEach((r) => (row(r.b).expenses += r.c));
  return [...rows.values()].sort((a, b) => b.income - a.income);
}

/** Income and expenses per day (or per month for long ranges). */
export async function series(from: string, to: string, ids: string[] | null) {
  const { unit, keys } = buckets(from, to);
  const fmt = unit === "day" ? "YYYY-MM-DD" : "YYYY-MM";
  const [inc, exp] = await Promise.all([
    db.select({ k: sql<string>`to_char(${schema.incomeEntries.entryDate}, ${fmt})`, c: sql<number>`sum(${schema.incomeEntries.amountCents})::bigint`.mapWith(Number) }).from(schema.incomeEntries).where(where(schema.incomeEntries, from, to, ids)).groupBy(sql`1`),
    db.select({ k: sql<string>`to_char(${schema.expenses.entryDate}, ${fmt})`, c: sql<number>`sum(${schema.expenses.amountCents})::bigint`.mapWith(Number) }).from(schema.expenses).where(where(schema.expenses, from, to, ids)).groupBy(sql`1`),
  ]);
  const i = new Map(inc.map((r) => [r.k, r.c]));
  const e = new Map(exp.map((r) => [r.k, r.c]));
  return { unit, points: keys.map((k) => ({ key: k, income: i.get(k) ?? 0, expenses: e.get(k) ?? 0 })) };
}

export async function branchOptions(user: SessionUser) {
  const scope = branchScope(user);
  const rows = await db.select({ id: schema.branches.id, name: schema.branches.name }).from(schema.branches).orderBy(schema.branches.name);
  return scope ? rows.filter((b) => scope.includes(b.id)) : rows;
}

