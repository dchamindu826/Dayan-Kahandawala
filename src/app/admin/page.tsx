import { desc, eq, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireUser } from "@/lib/auth";
import { PageHead, Tile } from "@/components/AppShell";
import { systemLink } from "@/lib/urls";
import { branchScope, totals } from "@/lib/ledger";
import { lkr, resolveRange } from "@/lib/money";
import { healthReport } from "@/lib/health";

export const metadata = { title: "Admin" };

export default async function AdminHome() {
  const user = await requireUser({ system: "admin" });
  const month = resolveRange({ period: "month" });
  const today = resolveRange({ period: "today" });
  const seesMoney = user.permissions.some((p) => p === "admin.income" || p === "admin.expenses" || p === "admin.reports");
  const scope = branchScope(user);
  const [[users], [branches], [roles], recent, m, t, health] = await Promise.all([
    db.select({ n: sql<number>`count(*)::int`, active: sql<number>`count(*) filter (where ${schema.users.active})::int` }).from(schema.users),
    db.select({ n: sql<number>`count(*)::int` }).from(schema.branches),
    db.select({ n: sql<number>`count(*)::int` }).from(schema.roles),
    db
      .select({ at: schema.auditLog.at, action: schema.auditLog.action, system: schema.auditLog.system, who: schema.users.name })
      .from(schema.auditLog)
      .leftJoin(schema.users, eq(schema.auditLog.userId, schema.users.id))
      .orderBy(desc(schema.auditLog.at))
      .limit(8),
    seesMoney ? totals(month.from, month.to, scope) : null,
    seesMoney ? totals(today.from, today.to, scope) : null,
    user.isSuperAdmin ? healthReport() : null,
  ]);

  return (
    <>
      <PageHead title={`Good day, ${user.name.split(" ")[0]}`} sub="Admin overview" />
      {m && t && (
        <div className="tiles">
          <Tile label="Income today" value={lkr(t.income)} hint={`${t.incomeCount} entries`} />
          <Tile label="Income this month" value={lkr(m.income)} />
          <Tile label="Expenses this month" value={lkr(m.expenses)} />
          <Tile label="Net this month" value={<span className={m.net < 0 ? "neg" : ""}>{lkr(m.net)}</span>} hint="Open Reports for details" />
        </div>
      )}
      <div className="tiles">
        <Tile label="Users" value={users.n} hint={`${users.active} active`} />
        <Tile label="Branches" value={branches.n} />
        <Tile label="Roles" value={roles.n} />
      </div>
      {branches.n === 0 && (
        <div className="card glass">
          <h2>Getting started</h2>
          <p style={{ margin: 0, color: "var(--muted)" }}>
            Add your first branch, then create users for the front desk and teachers.{" "}
            <a href={systemLink("admin", "/branches")}>Add a branch →</a>
          </p>
        </div>
      )}
      {health && (
        <div className="card glass">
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
        </div>
      )}
      <div className="card glass">
        <h2>Latest activity</h2>
        {recent.length === 0 ? (
          <p style={{ color: "var(--muted)", margin: 0 }}>Nothing yet.</p>
        ) : (
          <table className="tbl">
            <tbody>
              {recent.map((r, i) => (
                <tr key={i}>
                  <td style={{ width: 170, color: "var(--muted)" }}>{r.at.toLocaleString("en-GB", { timeZone: "Asia/Colombo" })}</td>
                  <td>{r.who ?? "—"}</td>
                  <td>
                    <span className="chip">{r.system}</span> {r.action.replaceAll("_", " ")}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </>
  );
}
