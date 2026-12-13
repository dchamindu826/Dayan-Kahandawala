import { and, desc, eq, gte, inArray, lte, sql, type SQL } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { db, schema } from "@/db";
import { requireUser } from "@/lib/auth";
import { branchFilter, branchOptions, expensesByCategory, totals } from "@/lib/ledger";
import { EXPENSE_CATEGORIES, fmtDate, lkr, METHOD_LABEL, resolveRange, todayLK } from "@/lib/money";
import { systemLink } from "@/lib/urls";
import { Empty, PageHead, Tile } from "@/components/AppShell";
import PeriodFilter from "@/components/PeriodFilter";
import { AddExpenseSheet, VoidSheet } from "../MoneyForms";
import Pager from "../Pager";

export const metadata = { title: "Expenses" };
const PAGE = 50;

type SP = { period?: string; from?: string; to?: string; branch?: string; category?: string; page?: string };

export default async function ExpensesPage({ searchParams }: { searchParams: Promise<SP> }) {
  const sp = await searchParams;
  const user = await requireUser({ system: "admin", permission: "admin.expenses" });
  const range = resolveRange(sp);
  const { ids, picked } = branchFilter(user, sp.branch);
  const category = sp.category || null;
  const page = Math.max(1, Number(sp.page) || 1);

  const voider = alias(schema.users, "voider");
  const parts: SQL[] = [gte(schema.expenses.entryDate, range.from), lte(schema.expenses.entryDate, range.to)];
  if (ids) parts.push(inArray(schema.expenses.branchId, ids));
  if (category) parts.push(eq(schema.expenses.category, category));

  const [sum, cats, branches, used, rows] = await Promise.all([
    totals(range.from, range.to, ids),
    expensesByCategory(range.from, range.to, ids),
    branchOptions(user),
    db.selectDistinct({ c: schema.expenses.category }).from(schema.expenses).orderBy(sql`1`),
    db
      .select({ e: schema.expenses, branch: schema.branches.name, by: schema.users.name, voidedByName: voider.name })
      .from(schema.expenses)
      .leftJoin(schema.branches, eq(schema.expenses.branchId, schema.branches.id))
      .leftJoin(schema.users, eq(schema.expenses.createdBy, schema.users.id))
      .leftJoin(voider, eq(schema.expenses.voidedBy, voider.id))
      .where(and(...parts))
      .orderBy(desc(schema.expenses.entryDate), desc(schema.expenses.createdAt))
      .limit(PAGE + 1)
      .offset((page - 1) * PAGE),
  ]);
  const categories = [...new Set([...EXPENSE_CATEGORIES, ...used.map((u) => u.c)])];
  const hasMore = rows.length > PAGE;
  const list = rows.slice(0, PAGE);
  const filterHref = (c: string | null) => {
    const q = new URLSearchParams(Object.entries({ ...sp, category: c ?? undefined, page: undefined }).filter(([, v]) => v) as [string, string][]);
    return `${systemLink("admin", "/expenses")}?${q}`;
  };

  return (
    <>
      <PageHead title="Expenses" sub={range.label} actions={<AddExpenseSheet branches={branches} today={todayLK()} categories={categories} />} />
      <PeriodFilter period={range.period} from={range.from} to={range.to} branches={branches} branch={picked} />
      <div className="tiles">
        <Tile label="Total expenses" value={lkr(sum.expenses)} hint={`${sum.expenseCount} entries`} />
        {cats.slice(0, 7).map((c) => (
          <a key={c.key} href={filterHref(category === c.key ? null : c.key)} className={`tile glass tile-link${category === c.key ? " on" : ""}`}>
            <span>{c.key}</span>
            <strong>{lkr(c.c)}</strong>
            <small>{c.n} entries{category === c.key ? " · showing only these" : ""}</small>
          </a>
        ))}
      </div>
      {list.length === 0 ? (
        <Empty title="No expenses in this period" />
      ) : (
        <div className="card glass" style={{ padding: 6, overflowX: "auto" }}>
          <table className="tbl">
            <thead>
              <tr><th>Date</th><th>Category</th><th>Paid to</th><th>Branch</th><th>Paid by</th><th style={{ textAlign: "right" }}>Amount</th><th /></tr>
            </thead>
            <tbody>
              {list.map(({ e, branch, by, voidedByName }) => (
                <tr key={e.id} className={e.voidedAt ? "voided" : ""}>
                  <td style={{ whiteSpace: "nowrap" }}>{fmtDate(e.entryDate)}</td>
                  <td><span className="chip exp">{e.category}</span></td>
                  <td>
                    {e.paidTo ?? "—"}
                    <div className="meta">
                      {[e.description, by && `by ${by}`].filter(Boolean).join(" · ")}
                      {e.voidedAt && ` · voided by ${voidedByName ?? "—"}: ${e.voidReason}`}
                    </div>
                  </td>
                  <td>{branch ?? "—"}</td>
                  <td>{METHOD_LABEL[e.method]}</td>
                  <td className="num">{lkr(e.amountCents)}</td>
                  <td style={{ textAlign: "right" }}>{!e.voidedAt && <VoidSheet kind="expense" id={e.id} label={`${e.category} (${lkr(e.amountCents)})`} />}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <Pager base={systemLink("admin", "/expenses")} sp={sp} page={page} hasMore={hasMore} />
    </>
  );
}
