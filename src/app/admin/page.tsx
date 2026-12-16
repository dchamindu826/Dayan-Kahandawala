import { and, asc, desc, eq, gte, inArray, isNull, lte, sql, type SQL } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireUser } from "@/lib/auth";
import Icon from "@/components/Icons";
import { systemHome, systemLink } from "@/lib/urls";
import { branchScope, incomeBySource, series, totals } from "@/lib/ledger";
import { EXPENSE_CATEGORIES, lkr, monthStart, shift, todayLK } from "@/lib/money";
import { healthReport } from "@/lib/health";
import { dayMonthYear, weekday } from "@/lib/greet";
import { AddExpenseSheet, AddIncomeSheet } from "./MoneyForms";
import { UserSheet } from "./users/UserForms";

export const metadata = { title: "Admin" };

const pct = (a: number, b: number) => (b ? Math.round(((a - b) / Math.abs(b)) * 100) : null);
const short = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });

export default async function AdminHome() {
  const user = await requireUser({ system: "admin" });
  const has = (p: string) => user.permissions.includes(p);
  const seesMoney = has("admin.income") || has("admin.expenses") || has("admin.reports");
  const scope = branchScope(user);
  const today = todayLK();
  const mFrom = monthStart(today);
  // Same days of last month, for a fair comparison (1–13 Nov against 1–13 Dec)
  const pFrom = shift(mFrom, { months: -1 });
  const pTo = [shift(pFrom, { days: Number(today.slice(8)) - 1 }), shift(mFrom, { days: -1 })].sort()[0];
  const sixFrom = shift(mFrom, { months: -5 });

  const moneyWhere = (t: typeof schema.incomeEntries | typeof schema.expenses) => {
    const w: SQL[] = [isNull(t.voidedAt)];
    if (scope) w.push(inArray(t.branchId, scope));
    return w;
  };

  const [[users], branches, recent, m, prev, sources, six, latestIn, latestOut, health, roles] = await Promise.all([
    db.select({ n: sql<number>`count(*)::int`, active: sql<number>`count(*) filter (where ${schema.users.active})::int` }).from(schema.users),
    db.select({ id: schema.branches.id, name: schema.branches.name }).from(schema.branches).orderBy(asc(schema.branches.name)),
    db
      .select({ at: schema.auditLog.at, action: schema.auditLog.action, system: schema.auditLog.system, who: schema.users.name })
      .from(schema.auditLog)
      .leftJoin(schema.users, eq(schema.auditLog.userId, schema.users.id))
      .orderBy(desc(schema.auditLog.at))
      .limit(8),
    seesMoney ? totals(mFrom, today, scope) : null,
    seesMoney ? totals(pFrom, pTo, scope) : null,
    seesMoney ? incomeBySource(mFrom, today, scope) : [],
    seesMoney ? series(sixFrom, today, scope) : null,
    seesMoney
      ? db
          .select({ d: schema.incomeEntries.entryDate, what: schema.incomeEntries.description, source: schema.incomeEntries.source, c: schema.incomeEntries.amountCents, b: schema.branches.name, at: schema.incomeEntries.createdAt })
          .from(schema.incomeEntries)
          .leftJoin(schema.branches, eq(schema.incomeEntries.branchId, schema.branches.id))
          .where(and(...moneyWhere(schema.incomeEntries), lte(schema.incomeEntries.entryDate, today), gte(schema.incomeEntries.entryDate, pFrom)))
          .orderBy(desc(schema.incomeEntries.entryDate), desc(schema.incomeEntries.createdAt))
          .limit(6)
      : [],
    seesMoney
      ? db
          .select({ d: schema.expenses.entryDate, what: schema.expenses.category, to: schema.expenses.paidTo, c: schema.expenses.amountCents, b: schema.branches.name, at: schema.expenses.createdAt })
          .from(schema.expenses)
          .leftJoin(schema.branches, eq(schema.expenses.branchId, schema.branches.id))
          .where(and(...moneyWhere(schema.expenses), lte(schema.expenses.entryDate, today), gte(schema.expenses.entryDate, pFrom)))
          .orderBy(desc(schema.expenses.entryDate), desc(schema.expenses.createdAt))
          .limit(6)
      : [],
    user.isSuperAdmin ? healthReport() : null,
    has("admin.users") ? db.select({ id: schema.roles.id, name: schema.roles.name, isSuperAdmin: schema.roles.isSuperAdmin }).from(schema.roles).orderBy(asc(schema.roles.name)) : [],
  ]);

  const myBranches = scope ? branches.filter((b) => scope.includes(b.id)) : branches;
  const src = (k: string) => sources.find((s) => s.key === k)?.c ?? 0;
  const posIncome = src("pos_rent") + src("pos_damage") + src("pos_sale") + src("pos_order") + src("pos_other");
  const money = [
    ...latestIn.map((r) => ({ in: true, d: r.d, at: r.at, title: r.source === "class_fee" ? "Class fee" : r.source.startsWith("pos") ? "Costume rent" : "Other income", detail: r.source === "manual" ? r.what : "", b: r.b, c: r.c })),
    ...latestOut.map((r) => ({ in: false, d: r.d, at: r.at, title: r.what, detail: r.to ?? "", b: r.b, c: r.c })),
  ]
    .sort((a, b) => b.d.localeCompare(a.d) || b.at.getTime() - a.at.getTime())
    .slice(0, 6);
  const points = six?.points ?? [];
  const maxBar = Math.max(1, ...points.flatMap((p) => [p.income, p.expenses]));
  const growth = m && prev ? pct(m.income, prev.income) : null;
  const opts = myBranches.map((b) => ({ id: b.id, name: b.name }));
  const systems = user.systems.filter((s) => s !== "admin");

  const monthWord = new Date(`${mFrom}T00:00:00Z`).toLocaleDateString("en-GB", { month: "long", timeZone: "UTC" });
  const acts = (
    <>
      {has("admin.income") && <AddIncomeSheet branches={opts} today={today} />}
      {has("admin.expenses") && <AddExpenseSheet branches={opts} today={today} categories={[...EXPENSE_CATEGORIES]} />}
      {has("admin.users") && <UserSheet roles={roles.filter((r) => user.isSuperAdmin || !r.isSuperAdmin).map((r) => ({ id: r.id, name: r.name }))} branches={branches} />}
    </>
  );
  return (
    <>
      <header className="bhead">
        <div>
          <h1>{seesMoney ? `${monthWord} so far` : `Admin, ${weekday()}`}</h1>
          <p>Up to {dayMonthYear()}, {scope ? myBranches.map((b) => b.name).join(" and ") || "your branches" : "all branches"}</p>
        </div>
        <div className="pills">
          <span className="pill"><b>{users.active}</b> active users</span>
          <span className="pill"><b>{branches.length}</b> branch{branches.length === 1 ? "" : "es"}</span>
        </div>
      </header>

      {branches.length === 0 && (
        <div className="card glass">
          <h2>Start with a branch</h2>
          <p className="muted" style={{ margin: 0 }}>
            Add your first branch, then create users for the front desk and teachers. <a href={systemLink("admin", "/branches")}>Add a branch</a>
          </p>
        </div>
      )}

      <div className="bento">
        {m && prev && (
          <>
            <section className="bt sun r-bl" style={{ justifyContent: "space-between" }}>
              <b style={{ fontSize: 15 }}>Income</b>
              <span className="big">{lkr(m.income)}</span>
              <small>{growth === null ? `${m.incomeCount} entries` : `${growth >= 0 ? "+" : ""}${growth}% on ${short(pFrom)} to ${short(pTo)}`}</small>
            </section>
            <section className="bt dark" style={{ justifyContent: "space-between" }}>
              <b style={{ fontSize: 15 }}>Expenses</b>
              <span className="big">{lkr(m.expenses)}</span>
              <small>{short(pFrom)} to {short(pTo)}: {lkr(prev.expenses)}</small>
            </section>
            <section className="bt mag r-tl" style={{ justifyContent: "flex-end", gap: 4 }}>
              <small>Net profit</small>
              <span className="big">{lkr(m.net)}</span>
              <small>{m.income ? `${Math.round((m.net / m.income) * 100)}% of income` : "No income yet"}</small>
            </section>
            <section className="bt soft">
              <h2>Where it came from</h2>
              {[
                ["Costume rent", posIncome],
                ["Class fees", src("class_fee")],
                ["Other", m.income - posIncome - src("class_fee")],
              ].map(([label, c]) => (
                <div key={label as string} className="partbar">
                  <div><b>{label}</b><span>{lkr(c as number)}</span></div>
                  <div className="track"><i style={{ width: `${m.income ? ((c as number) / m.income) * 100 : 0}%` }} /></div>
                </div>
              ))}
            </section>
          </>
        )}

        {six && (
          <section className="bt line c3 r2" style={{ gridColumn: "span 3" }}>
            <div className="ch">
              <h2>Six months of income and expenses</h2>
              <span className="legend2"><i style={{ background: "var(--mag)" }} />Income<i style={{ background: "var(--sun)" }} />Expenses</span>
            </div>
            <div className="wk" style={{ ["--n" as string]: points.length }}>
              {points.map((p) => {
                const net = p.income - p.expenses;
                return (
                  <div key={p.key} title={`${p.key}: income ${lkr(p.income)}, expenses ${lkr(p.expenses)}`}>
                    <div className="bp">
                      <i className="in" style={{ height: `${(p.income / maxBar) * 100}%` }} />
                      <i className="out" style={{ height: `${(p.expenses / maxBar) * 100}%` }} />
                    </div>
                    {new Date(`${p.key}-01T00:00:00Z`).toLocaleDateString("en-GB", { month: "short", timeZone: "UTC" })}
                    <strong className={net < 0 ? "neg" : ""}>{net < 0 ? "−" : ""}{Math.round(Math.abs(net) / 100000)}k</strong>
                  </div>
                );
              })}
            </div>
            <small className="muted">The figure under each month is the profit in thousands of rupees. This month is the month so far.</small>
          </section>
        )}

        {systems.length > 0 && (
          <section className="bt soft">
            <h2>Systems</h2>
            {systems.includes("pos") && (
              <a className="sysl" href={systemHome("pos")} style={{ background: "var(--card)" }}>
                <span className="ic" style={{ borderRadius: "50%" }}><Icon name="shirt" size={22} /></span>
                <span><b>Costume POS</b><small>Stock, punch in and out</small></span>
                <Icon name="open" size={18} />
              </a>
            )}
            {systems.includes("classes") && (
              <a className="sysl" href={systemHome("classes")} style={{ background: "var(--card)" }}>
                <span className="ic" style={{ borderRadius: "50%" }}><Icon name="cap" size={22} /></span>
                <span><b>Class dashboard</b><small>Classes and fees</small></span>
                <Icon name="open" size={18} />
              </a>
            )}
          </section>
        )}

        {(has("admin.income") || has("admin.expenses") || has("admin.users")) && (
          <section className="bt mag hero-acts-tile">
            <h2>Add</h2>
            <div style={{ display: "grid", gap: 8 }}>{acts}</div>
          </section>
        )}

        {seesMoney && (
          <section className="bt line c2" style={{ gridColumn: "span 4" }}>
            <div className="ch"><h2>Latest money in and out</h2>{has("admin.reports") && <a href={systemLink("admin", "/reports")}>Reports</a>}</div>
            {money.length === 0 ? (
              <p className="muted">Nothing yet.</p>
            ) : (
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(320px, 1fr))", columnGap: 28 }}>
                {money.map((x, i) => (
                  <div key={i} className="orow plain">
                    <div>
                      <b>{x.title}</b>
                      <small>{short(x.d)}, {x.b ?? "no branch"}{x.detail ? `, ${x.detail}` : ""}</small>
                    </div>
                    <b className={`num ${x.in ? "pos" : "neg"}`}>{x.in ? "+" : "−"} {lkr(x.c)}</b>
                  </div>
                ))}
              </div>
            )}
          </section>
        )}
      </div>

      {health && (
        <section className="card glass" style={{ marginTop: 28 }}>
          <h2>System health {health.ok ? <span className="badge ok">All good</span> : <span className="badge late">Needs attention</span>}</h2>
          <table className="tbl">
            <tbody>
              {health.checks.map((c) => (
                <tr key={c.name}>
                  <td style={{ width: 160 }}><b>{c.name}</b></td>
                  <td>{c.detail}</td>
                  <td style={{ textAlign: "right" }}>{c.ok ? <span className="badge ok">OK</span> : <span className="badge late">Check</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}
      <section className="card glass" style={{ marginTop: health ? 0 : 28 }}>
        <h2>Latest activity</h2>
        {recent.length === 0 ? (
          <p className="muted" style={{ margin: 0 }}>Nothing yet.</p>
        ) : (
          <table className="tbl">
            <tbody>
              {recent.map((r, i) => (
                <tr key={i}>
                  <td style={{ width: 180 }} className="muted">{r.at.toLocaleString("en-GB", { timeZone: "Asia/Colombo", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}</td>
                  <td>{r.who ?? "—"}</td>
                  <td><span className="chip">{r.system}</span> {r.action.replaceAll("_", " ")}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </>
  );
}
