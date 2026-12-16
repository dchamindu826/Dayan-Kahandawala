import Link from "next/link";
import { and, asc, desc, inArray, type SQL } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireUser } from "@/lib/auth";
import { branchScope } from "@/lib/ledger";
import { lkr, todayLK } from "@/lib/money";
import { ORDER_STATUS_LABEL, orderMoney } from "@/lib/pos/orders";
import { PageHead } from "@/components/AppShell";
import { systemLink } from "@/lib/urls";
import { NewOrder } from "./OrderForms";

export const metadata = { title: "Made to order" };

const TABS = {
  open: { label: "In the workshop", status: ["ordered", "making", "ready"] },
  out: { label: "With customers", status: ["delivered", "returned"] },
  closed: { label: "Closed", status: ["closed"] },
  cancelled: { label: "Cancelled", status: ["cancelled"] },
} as const;

export default async function OrdersPage({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const user = await requireUser({ system: "pos", permission: "pos.orders" });
  const sp = await searchParams;
  const tab = (sp.tab && sp.tab in TABS ? sp.tab : "open") as keyof typeof TABS;
  const scope = branchScope(user);
  const where: SQL[] = [inArray(schema.orders.status, [...TABS[tab].status])];
  if (scope) where.push(inArray(schema.orders.branchId, scope));
  const rows = await db
    .select()
    .from(schema.orders)
    .where(and(...where))
    .orderBy(tab === "open" ? asc(schema.orders.readyBy) : desc(schema.orders.updatedAt))
    .limit(300);
  const pays = rows.length ? await db.select().from(schema.orderPayments).where(inArray(schema.orderPayments.orderId, rows.map((r) => r.id))) : [];
  const branches = await db.select({ id: schema.branches.id, name: schema.branches.name }).from(schema.branches);
  const myBranches = scope ? branches.filter((b) => scope.includes(b.id)) : branches;
  const today = todayLK();

  return (
    <>
      <PageHead title="Made to order" sub="Costumes made when stock is short — to rent or to sell" actions={<NewOrder branches={myBranches} today={today} base={systemLink("pos", "/orders")} />} />
      <div className="tabs2">
        {Object.entries(TABS).map(([k, t]) => (
          <Link key={k} href={`${systemLink("pos", "/orders")}?tab=${k}`} className={tab === k ? "on" : ""}>{t.label}</Link>
        ))}
      </div>
      <div className="card glass" style={{ padding: 6, overflowX: "auto" }}>
        <table className="tbl">
          <thead><tr><th>Order</th><th>Customer</th><th>Work</th><th>Dates</th><th>Status</th><th style={{ textAlign: "right" }}>Money</th></tr></thead>
          <tbody>
            {rows.length === 0 && <tr><td colSpan={6} style={{ color: "var(--muted)" }}>{tab === "open" ? "Nothing in the workshop. Take a new order when the stock is short." : "Nothing here."}</td></tr>}
            {rows.map((o) => {
              const m = orderMoney(o, pays.filter((p) => p.orderId === o.id));
              const late = tab === "open" && o.readyBy < today;
              const lateBack = o.status === "delivered" && o.returnBy && o.returnBy < today;
              const href = systemLink("pos", `/orders/${o.id}`);
              return (
                <tr key={o.id}>
                  <td><Link href={href}><code>{o.code}</code></Link><div className="meta">{o.kind === "rent" ? "To rent" : "To sell"}</div></td>
                  <td>{o.buyerName}{o.buyerPhone && <div className="meta">{o.buyerPhone}</div>}</td>
                  <td>{o.lines.slice(0, 2).map((l, i) => <div key={i}>{l.qty > 1 ? `${l.qty} × ` : ""}{l.description}</div>)}{o.lines.length > 2 && <div className="meta">+{o.lines.length - 2} more</div>}</td>
                  <td>
                    <div>Ready {o.readyBy}{late && <span className="badge late" style={{ marginLeft: 6 }}>late</span>}</div>
                    {o.returnBy && <div className="meta">Back by {o.returnBy}{lateBack && <span className="badge late" style={{ marginLeft: 6 }}>overdue</span>}</div>}
                  </td>
                  <td><span className={`chip ord-${o.status}`}>{ORDER_STATUS_LABEL[o.status]}</span></td>
                  <td className="num">{lkr(o.totalCents)}<div className="meta">{m.dueCents ? `${lkr(m.dueCents)} due` : "Paid"}</div></td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </>
  );
}
