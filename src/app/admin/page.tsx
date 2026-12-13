import { desc, eq, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireUser } from "@/lib/auth";
import { PageHead, Tile } from "@/components/AppShell";
import { systemLink } from "@/lib/urls";

export const metadata = { title: "Admin" };

export default async function AdminHome() {
  const user = await requireUser({ system: "admin" });
  const [[users], [branches], [roles], recent] = await Promise.all([
    db.select({ n: sql<number>`count(*)::int`, active: sql<number>`count(*) filter (where ${schema.users.active})::int` }).from(schema.users),
    db.select({ n: sql<number>`count(*)::int` }).from(schema.branches),
    db.select({ n: sql<number>`count(*)::int` }).from(schema.roles),
    db
      .select({ at: schema.auditLog.at, action: schema.auditLog.action, system: schema.auditLog.system, who: schema.users.name })
      .from(schema.auditLog)
      .leftJoin(schema.users, eq(schema.auditLog.userId, schema.users.id))
      .orderBy(desc(schema.auditLog.at))
      .limit(8),
  ]);

  return (
    <>
      <PageHead title={`Good day, ${user.name.split(" ")[0]}`} sub="Admin overview" />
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
      <p style={{ color: "var(--muted)", fontSize: 13 }}>Income, expenses and reports arrive in Phase 2.</p>
    </>
  );
}
