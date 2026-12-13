import { desc, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireUser } from "@/lib/auth";
import { Empty, PageHead } from "@/components/AppShell";

export const metadata = { title: "Audit trail" };

export default async function AuditPage() {
  await requireUser({ system: "admin", permission: "admin.audit" });
  const rows = await db
    .select({ id: schema.auditLog.id, at: schema.auditLog.at, system: schema.auditLog.system, action: schema.auditLog.action, details: schema.auditLog.details, who: schema.users.name })
    .from(schema.auditLog)
    .leftJoin(schema.users, eq(schema.auditLog.userId, schema.users.id))
    .orderBy(desc(schema.auditLog.at))
    .limit(300);

  return (
    <>
      <PageHead title="Audit trail" sub="Every sign in and change, newest first (last 300)" />
      {rows.length === 0 ? (
        <Empty title="No activity yet" />
      ) : (
        <div className="card glass" style={{ padding: 6, overflowX: "auto" }}>
          <table className="tbl">
            <thead>
              <tr><th>When</th><th>Who</th><th>System</th><th>Action</th><th>Details</th></tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id}>
                  <td style={{ whiteSpace: "nowrap", color: "var(--muted)" }}>{r.at.toLocaleString("en-GB", { timeZone: "Asia/Colombo" })}</td>
                  <td>{r.who ?? "—"}</td>
                  <td><span className="chip">{r.system}</span></td>
                  <td>{r.action.replaceAll("_", " ")}</td>
                  <td style={{ fontSize: 12, color: "var(--muted)", maxWidth: 360, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                    {r.details ? JSON.stringify(r.details) : ""}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
