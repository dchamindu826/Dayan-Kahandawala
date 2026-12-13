import { desc, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireUser } from "@/lib/auth";
import { Empty, PageHead } from "@/components/AppShell";

export const metadata = { title: "POS audit trail" };

const LABEL: Record<string, string> = {
  items_issued: "Issued",
  items_returned: "Returned",
  deposit_settled: "Deposit settled",
  stock_in: "Stock in",
  customer_saved: "Customer saved",
};

function summary(d: Record<string, unknown> | null) {
  if (!d) return "";
  const parts: string[] = [];
  if (d.bill) parts.push(String(d.bill));
  if (d.customer) parts.push(String(d.customer));
  if (d.pieces) parts.push(`${d.pieces} pcs`);
  if (typeof d.rentCents === "number") parts.push(`rent Rs. ${(d.rentCents as number) / 100}`);
  if (typeof d.refundCents === "number") parts.push(`refund Rs. ${(d.refundCents as number) / 100}`);
  if (Array.isArray(d.manualDiscounts) && d.manualDiscounts.length) parts.push(`discount by hand: ${(d.manualDiscounts as string[]).join(", ")}`);
  if (d.code) parts.push(String(d.code));
  if (d.name) parts.push(String(d.name));
  if (d.note) parts.push(String(d.note));
  return parts.join(" · ") || JSON.stringify(d).slice(0, 140);
}

export default async function PosAudit() {
  await requireUser({ system: "pos", permission: "pos.audit" });
  const rows = await db
    .select({ a: schema.auditLog, who: schema.users.name })
    .from(schema.auditLog)
    .leftJoin(schema.users, eq(schema.auditLog.userId, schema.users.id))
    .where(eq(schema.auditLog.system, "pos"))
    .orderBy(desc(schema.auditLog.at))
    .limit(300);
  return (
    <>
      <PageHead title="Audit trail" sub="Everything done in the POS, newest first (last 300)" />
      {rows.length === 0 ? (
        <Empty title="No activity yet" />
      ) : (
        <div className="card glass" style={{ padding: 6, overflowX: "auto" }}>
          <table className="tbl">
            <thead><tr><th>When</th><th>Who</th><th>What</th><th>Details</th></tr></thead>
            <tbody>
              {rows.map(({ a, who }) => (
                <tr key={a.id}>
                  <td style={{ whiteSpace: "nowrap", color: "var(--muted)" }}>{a.at.toLocaleString("en-GB", { timeZone: "Asia/Colombo" })}</td>
                  <td>{who ?? "—"}</td>
                  <td>{LABEL[a.action] ?? a.action.replaceAll("_", " ")}</td>
                  <td style={{ fontSize: 13 }}>{summary(a.details as Record<string, unknown> | null)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
