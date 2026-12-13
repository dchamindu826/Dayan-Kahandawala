import { requireUser } from "@/lib/auth";
import { branchFilter, branchOptions, byBranch, expensesByCategory, incomeBySource, series, totals } from "@/lib/ledger";
import { lkr, previousRange, resolveRange, SOURCE_LABEL } from "@/lib/money";
import { systemLink } from "@/lib/urls";
import { PageHead } from "@/components/AppShell";
import PeriodFilter from "@/components/PeriodFilter";
import MoneyChart from "@/components/MoneyChart";

export const metadata = { title: "Reports" };

type SP = { period?: string; from?: string; to?: string; branch?: string };

function change(now: number, before: number) {
  if (!before) return now ? "No figures for the period before" : "";
  const pct = Math.round(((now - before) / Math.abs(before)) * 100);
  return `${pct >= 0 ? "▲" : "▼"} ${Math.abs(pct)}% vs ${lkr(before)} before`;
}

function Bars({ rows, color, total }: { rows: { name: string; c: number; n: number }[]; color: string; total: number }) {
  if (!rows.length) return <p style={{ color: "var(--muted)", margin: 0 }}>Nothing in this period.</p>;
  return (
    <>
      {rows.map((r) => (
        <div key={r.name} className="bar-row">
          <span>{r.name} <small style={{ color: "var(--muted)" }}>· {r.n}</small></span>
          <strong style={{ fontVariantNumeric: "tabular-nums" }}>{lkr(r.c)} <small style={{ color: "var(--muted)", fontWeight: 500 }}>{total ? Math.round((r.c / total) * 100) : 0}%</small></strong>
          <div className="track"><i style={{ width: `${total ? (r.c / total) * 100 : 0}%`, background: color }} /></div>
        </div>
      ))}
    </>
  );
}

export default async function ReportsPage({ searchParams }: { searchParams: Promise<SP> }) {
  const sp = await searchParams;
  const user = await requireUser({ system: "admin", permission: "admin.reports" });
  const range = resolveRange(sp);
  const prev = previousRange(range);
  const { ids, picked } = branchFilter(user, sp.branch);

  const [now, before, chart, sources, cats, branchRows, branches] = await Promise.all([
    totals(range.from, range.to, ids),
    totals(prev.from, prev.to, ids),
    series(range.from, range.to, ids),
    incomeBySource(range.from, range.to, ids),
    expensesByCategory(range.from, range.to, ids),
    byBranch(range.from, range.to, ids),
    branchOptions(user),
  ]);
  const q = new URLSearchParams({ period: range.period, from: range.from, to: range.to, ...(picked ? { branch: picked } : {}) });
  const margin = now.income ? Math.round((now.net / now.income) * 100) : null;

  return (
    <>
      <PageHead
        title="Reports"
        sub={`${range.label}${picked ? ` · ${branches.find((b) => b.id === picked)?.name}` : ""}`}
        actions={<a className="btn ghost" href={`${systemLink("admin", "/reports/export")}?${q}`} download>Download CSV</a>}
      />
      <PeriodFilter period={range.period} from={range.from} to={range.to} branches={branches} branch={picked} />

      <div className="tiles">
        <div className="tile glass"><span>Income</span><strong>{lkr(now.income)}</strong><small>{change(now.income, before.income)}</small></div>
        <div className="tile glass"><span>Expenses</span><strong>{lkr(now.expenses)}</strong><small>{change(now.expenses, before.expenses)}</small></div>
        <div className="tile glass">
          <span>Net profit</span>
          <strong className={now.net < 0 ? "neg" : ""}>{lkr(now.net)}</strong>
          <small>{margin === null ? "No income yet" : margin >= 0 ? `${margin}% of income kept` : `Loss — spent ${100 - margin}% of income`}</small>
        </div>
      </div>

      <div className="card glass">
        <h2>Income vs expenses {chart.unit === "day" ? "by day" : "by month"}</h2>
        <MoneyChart points={chart.points} unit={chart.unit} />
      </div>

      <div className="grid2">
        <div className="card glass">
          <h2>Income by source</h2>
          <Bars rows={sources.map((s) => ({ name: SOURCE_LABEL[s.key], c: s.c, n: s.n }))} color="#8a4b9e" total={now.income} />
        </div>
        <div className="card glass">
          <h2>Expenses by category</h2>
          <Bars rows={cats.map((c) => ({ name: c.key, c: c.c, n: c.n }))} color="#e07a2e" total={now.expenses} />
        </div>
      </div>

      {branchRows.length > 0 && (
        <div className="card glass" style={{ overflowX: "auto" }}>
          <h2>By branch</h2>
          <table className="tbl">
            <thead><tr><th>Branch</th><th style={{ textAlign: "right" }}>Income</th><th style={{ textAlign: "right" }}>Expenses</th><th style={{ textAlign: "right" }}>Net</th></tr></thead>
            <tbody>
              {branchRows.map((b) => (
                <tr key={b.name}>
                  <td>{b.name}</td>
                  <td className="num">{lkr(b.income)}</td>
                  <td className="num">{lkr(b.expenses)}</td>
                  <td className={`num ${b.income - b.expenses < 0 ? "neg" : ""}`}>{lkr(b.income - b.expenses)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
