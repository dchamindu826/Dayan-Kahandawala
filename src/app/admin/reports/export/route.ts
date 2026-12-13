import { and, asc, eq, gte, inArray, isNull, lte, type SQL } from "drizzle-orm";
import { db, schema } from "@/db";
import { audit, getUser } from "@/lib/auth";
import { branchFilter } from "@/lib/ledger";
import { METHOD_LABEL, resolveRange, SOURCE_LABEL } from "@/lib/money";

export const dynamic = "force-dynamic";

/** CSV of every income and expense entry in the range (voided entries left out). Opens in Excel. */
export async function GET(req: Request) {
  const user = await getUser();
  if (!user || user.mustChangePassword || !user.permissions.includes("admin.reports")) return new Response("Not allowed", { status: 403 });
  const sp = Object.fromEntries(new URL(req.url).searchParams);
  const range = resolveRange(sp);
  const { ids } = branchFilter(user, sp.branch);

  const incWhere: SQL[] = [gte(schema.incomeEntries.entryDate, range.from), lte(schema.incomeEntries.entryDate, range.to), isNull(schema.incomeEntries.voidedAt)];
  const expWhere: SQL[] = [gte(schema.expenses.entryDate, range.from), lte(schema.expenses.entryDate, range.to), isNull(schema.expenses.voidedAt)];
  if (ids) {
    incWhere.push(inArray(schema.incomeEntries.branchId, ids));
    expWhere.push(inArray(schema.expenses.branchId, ids));
  }
  const [inc, exp] = await Promise.all([
    db.select({ e: schema.incomeEntries, b: schema.branches.name }).from(schema.incomeEntries).leftJoin(schema.branches, eq(schema.incomeEntries.branchId, schema.branches.id)).where(and(...incWhere)).orderBy(asc(schema.incomeEntries.entryDate)),
    db.select({ e: schema.expenses, b: schema.branches.name }).from(schema.expenses).leftJoin(schema.branches, eq(schema.expenses.branchId, schema.branches.id)).where(and(...expWhere)).orderBy(asc(schema.expenses.entryDate)),
  ]);

  // Quote every cell; neutralise values Excel would run as a formula
  const cell = (v: unknown) => {
    let s = v == null ? "" : String(v);
    if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
    return `"${s.replace(/"/g, '""')}"`;
  };
  const amount = (c: number) => (c / 100).toFixed(2);
  const lines = [["Date", "Type", "Source / Category", "Details", "Paid to", "Branch", "Paid by", "Amount (LKR)"].map(cell).join(",")];
  const rows = [
    ...inc.map(({ e, b }) => [e.entryDate, "Income", SOURCE_LABEL[e.source], e.description, "", b ?? "", METHOD_LABEL[e.method], amount(e.amountCents)]),
    ...exp.map(({ e, b }) => [e.entryDate, "Expense", e.category, e.description ?? "", e.paidTo ?? "", b ?? "", METHOD_LABEL[e.method], amount(-e.amountCents)]),
  ].sort((a, b) => String(a[0]).localeCompare(String(b[0])));
  rows.forEach((r) => lines.push(r.map(cell).join(",")));

  await audit({ userId: user.id, system: "admin", action: "report_exported", details: { from: range.from, to: range.to, rows: rows.length } });
  return new Response(`﻿${lines.join("\r\n")}\r\n`, {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": `attachment; filename="dayan-income-expenses-${range.from}-to-${range.to}.csv"`,
      "cache-control": "no-store",
    },
  });
}
