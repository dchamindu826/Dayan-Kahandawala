import Link from "next/link";
import { and, desc, eq, inArray, type SQL } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireUser } from "@/lib/auth";
import { branchScope } from "@/lib/ledger";
import { formatPhone } from "@/lib/phone";
import { PageHead } from "@/components/AppShell";
import { systemLink } from "@/lib/urls";
import { setEnquiryStatus } from "./actions";

export const metadata = { title: "Enquiries" };

const LABEL: Record<string, string> = { new: "New", contacted: "Called", joined: "Joined", closed: "Closed" };
const NEXT: Record<string, [string, string][]> = {
  new: [["contacted", "Mark called"], ["closed", "Close"]],
  contacted: [["joined", "Joined"], ["closed", "Close"]],
  joined: [],
  closed: [["new", "Open again"]],
};

export default async function EnquiriesPage({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const user = await requireUser({ system: "classes", permission: "classes.people" });
  const sp = await searchParams;
  const tab = sp.tab === "done" ? "done" : "open";
  const where: SQL[] = [inArray(schema.enquiries.status, tab === "open" ? ["new", "contacted"] : ["joined", "closed"])];
  const scope = branchScope(user);
  if (scope) where.push(inArray(schema.enquiries.branchId, scope));
  const rows = await db
    .select({ e: schema.enquiries, branch: schema.branches.name })
    .from(schema.enquiries)
    .leftJoin(schema.branches, eq(schema.branches.id, schema.enquiries.branchId))
    .where(and(...where))
    .orderBy(desc(schema.enquiries.createdAt))
    .limit(300);
  const fresh = rows.filter((r) => r.e.status === "new").length;
  const fmt = (d: Date) => d.toLocaleString("en-LK", { timeZone: "Asia/Colombo", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
  const base = systemLink("classes", "/enquiries");

  return (
    <>
      <PageHead title="Enquiries" sub={tab === "open" ? `${fresh} new from the website` : "Joined or closed"} />
      <div className="tabs2">
        <Link href={base} className={tab === "open" ? "on" : ""}>To follow up</Link>
        <Link href={`${base}?tab=done`} className={tab === "done" ? "on" : ""}>Done</Link>
      </div>
      <div className="card glass" style={{ padding: 6, overflowX: "auto" }}>
        <table className="tbl">
          <thead><tr><th>Student</th><th>Wants</th><th>Branch</th><th>Sent</th><th>Status</th><th /></tr></thead>
          <tbody>
            {rows.length === 0 && <tr><td colSpan={6} style={{ color: "var(--muted)" }}>{tab === "open" ? "No new applications. They arrive here from the Enroll button on the website." : "Nothing here yet."}</td></tr>}
            {rows.map(({ e, branch }) => (
              <tr key={e.id}>
                <td><b>{e.name}</b><div className="meta"><a href={`tel:${e.phone}`}>{formatPhone(e.phone)}</a>{e.age ? ` · age ${e.age}` : ""}{e.grade ? ` · ${e.grade}` : ""}</div></td>
                <td>{e.className ?? "Any class"}{e.note && <div className="meta">{e.note}</div>}</td>
                <td>{branch ?? "—"}</td>
                <td className="meta">{fmt(e.createdAt)}</td>
                <td><span className={`chip enq-${e.status}`}>{LABEL[e.status]}</span></td>
                <td style={{ textAlign: "right", whiteSpace: "nowrap" }}>
                  {NEXT[e.status].map(([to, label]) => (
                    <form key={to} action={setEnquiryStatus} style={{ display: "inline" }}>
                      <input type="hidden" name="id" value={e.id} />
                      <input type="hidden" name="status" value={to} />
                      <button className={`btn sm${to === "closed" ? " ghost" : ""}`} style={{ marginLeft: 6 }}>{label}</button>
                    </form>
                  ))}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
