import { and, desc, eq, gte, inArray, lte, type SQL } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { db, schema } from "@/db";
import { requireUser } from "@/lib/auth";
import { branchFilter, branchOptions, incomeBySource, totals } from "@/lib/ledger";
import { fmtDate, lkr, METHOD_LABEL, resolveRange, SOURCE_LABEL, todayLK } from "@/lib/money";
import { systemLink } from "@/lib/urls";
import { Empty, PageHead, Tile } from "@/components/AppShell";
import PeriodFilter from "@/components/PeriodFilter";
import { AddIncomeSheet, VoidSheet } from "../MoneyForms";
import Pager from "../Pager";

export const metadata = { title: "Income" };
const PAGE = 50;

type SP = { period?: string; from?: string; to?: string; branch?: string; source?: string; page?: string };

export default async function IncomePage({ searchParams }: { searchParams: Promise<SP> }) {
  const sp = await searchParams;
  const user = await requireUser({ system: "admin", permission: "admin.income" });
  const range = resolveRange(sp);
  const { ids, picked } = branchFilter(user, sp.branch);
  const source = sp.source && sp.source in SOURCE_LABEL ? sp.source : null;
  const page = Math.max(1, Number(sp.page) || 1);

  const voider = alias(schema.users, "voider");
  const parts: SQL[] = [gte(schema.incomeEntries.entryDate, range.from), lte(schema.incomeEntries.entryDate, range.to)];
  if (ids) parts.push(inArray(schema.incomeEntries.branchId, ids));
  if (source) parts.push(eq(schema.incomeEntries.source, source as (typeof schema.INCOME_SOURCES)[number]));

  const [sum, sources, branches, rows] = await Promise.all([
    totals(range.from, range.to, ids),
    incomeBySource(range.from, range.to, ids),
    branchOptions(user),
    db
      .select({
        e: schema.incomeEntries,
        branch: schema.branches.name,
        by: schema.users.name,
        voidedByName: voider.name,
      })
      .from(schema.incomeEntries)
      .leftJoin(schema.branches, eq(schema.incomeEntries.branchId, schema.branches.id))
      .leftJoin(schema.users, eq(schema.incomeEntries.createdBy, schema.users.id))
      .leftJoin(voider, eq(schema.incomeEntries.voidedBy, voider.id))
      .where(and(...parts))
      .orderBy(desc(schema.incomeEntries.entryDate), desc(schema.incomeEntries.createdAt))
      .limit(PAGE + 1)
      .offset((page - 1) * PAGE),
  ]);
  const hasMore = rows.length > PAGE;
  const list = rows.slice(0, PAGE);
  const filterHref = (s: string | null) => {
    const q = new URLSearchParams(Object.entries({ ...sp, source: s ?? undefined, page: undefined }).filter(([, v]) => v) as [string, string][]);
    return `${systemLink("admin", "/income")}?${q}`;
  };

  return (
    <>
      <PageHead title="Income" sub={range.label} actions={<AddIncomeSheet branches={branches} today={todayLK()} />} />
      <PeriodFilter period={range.period} from={range.from} to={range.to} branches={branches} branch={picked} />
      <div className="tiles">
        <Tile label="Total income" value={lkr(sum.income)} hint={`${sum.incomeCount} entries`} />
        {sources.map((s) => (
          <a key={s.key} href={filterHref(source === s.key ? null : s.key)} className={`tile glass tile-link${source === s.key ? " on" : ""}`}>
            <span>{SOURCE_LABEL[s.key]}</span>
            <strong>{lkr(s.c)}</strong>
            <small>{s.n} entries{source === s.key ? " · showing only these" : ""}</small>
          </a>
        ))}
      </div>
      {list.length === 0 ? (
        <Empty title="No income in this period">Costume rent and class fees appear here automatically once the POS and Class dashboard are running.</Empty>
      ) : (
        <div className="card glass" style={{ padding: 6, overflowX: "auto" }}>
          <table className="tbl">
            <thead>
              <tr><th>Date</th><th>Source</th><th>Details</th><th>Branch</th><th>Paid by</th><th style={{ textAlign: "right" }}>Amount</th><th /></tr>
            </thead>
            <tbody>
              {list.map(({ e, branch, by, voidedByName }) => (
                <tr key={e.id} className={e.voidedAt ? "voided" : ""}>
                  <td style={{ whiteSpace: "nowrap" }}>{fmtDate(e.entryDate)}</td>
                  <td><span className="chip">{SOURCE_LABEL[e.source]}</span></td>
                  <td>
                    {e.description}
                    <div className="meta">
                      {by ? `by ${by}` : ""}
                      {e.voidedAt && ` · voided by ${voidedByName ?? "—"}: ${e.voidReason}`}
                    </div>
                  </td>
                  <td>{branch ?? "—"}</td>
                  <td>{METHOD_LABEL[e.method]}</td>
                  <td className="num">{lkr(e.amountCents)}</td>
                  <td style={{ textAlign: "right" }}>
                    {!e.voidedAt && e.source === "manual" && <VoidSheet kind="income" id={e.id} label={`${e.description} (${lkr(e.amountCents)})`} />}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <Pager base={systemLink("admin", "/income")} sp={sp} page={page} hasMore={hasMore} />
    </>
  );
}
