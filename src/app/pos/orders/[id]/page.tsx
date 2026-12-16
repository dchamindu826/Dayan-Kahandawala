import Link from "next/link";
import { notFound } from "next/navigation";
import { asc, eq, inArray } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireUser } from "@/lib/auth";
import { branchScope } from "@/lib/ledger";
import { lkr, METHOD_LABEL, todayLK } from "@/lib/money";
import { ORDER_STATUS_LABEL, orderMoney } from "@/lib/pos/orders";
import { PageHead } from "@/components/AppShell";
import { systemLink } from "@/lib/urls";
import { CancelButton, DeliverButton, PayButton, PrintButton, ReturnButton, StepButton } from "../OrderForms";

export const metadata = { title: "Order" };

const PAY_LABEL: Record<string, string> = { advance: "Advance", balance: "Balance", deposit: "Deposit", damage: "Damage charge", refund: "Refund" };

export default async function OrderPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser({ system: "pos", permission: "pos.orders" });
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const o = await db.query.orders.findFirst({ where: eq(schema.orders.id, id) });
  const scope = branchScope(user);
  if (!o || (scope && o.branchId && !scope.includes(o.branchId))) notFound();
  const pays = await db.select().from(schema.orderPayments).where(eq(schema.orderPayments.orderId, id)).orderBy(asc(schema.orderPayments.at));
  const people = pays.length || o.createdBy
    ? await db.select({ id: schema.users.id, name: schema.users.name }).from(schema.users).where(inArray(schema.users.id, [...new Set([o.createdBy, ...pays.map((p) => p.userId)].filter(Boolean) as string[])]))
    : [];
  const branch = o.branchId ? await db.query.branches.findFirst({ where: eq(schema.branches.id, o.branchId) }) : null;
  const m = orderMoney(o, pays);
  const who = (uid: string | null) => people.find((p) => p.id === uid)?.name ?? "";
  const fmt = (d: Date) => d.toLocaleString("en-LK", { timeZone: "Asia/Colombo", day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" });
  const steps = o.kind === "rent" ? ["ordered", "making", "ready", "delivered", "returned", "closed"] : ["ordered", "making", "ready", "delivered", "closed"];
  const at = steps.indexOf(o.status);
  const workshop = ["ordered", "making", "ready"].includes(o.status);
  const today = todayLK();

  return (
    <>
      <PageHead
        title={`Order ${o.code}`}
        sub={`${o.kind === "rent" ? "Made to rent" : "Made to sell"} · ${o.buyerName}${branch ? ` · ${branch.name}` : ""}`}
        actions={<><Link className="btn ghost" href={systemLink("pos", "/orders")}>All orders</Link><PrintButton /></>}
      />

      {o.status === "cancelled" ? (
        <div className="alert warn no-print" style={{ marginBottom: 16 }}>Cancelled {o.cancelledAt ? fmt(o.cancelledAt) : ""}: {o.cancelReason}</div>
      ) : (
        <ol className="ord-steps no-print">
          {steps.map((s, i) => (
            <li key={s} className={i < at ? "done" : i === at ? "now" : ""}>{ORDER_STATUS_LABEL[s]}</li>
          ))}
        </ol>
      )}

      <div className="pos-grid">
        <div style={{ display: "grid", gap: 16 }}>
          <div className="panel glass">
            <h2>Work</h2>
            <table className="tbl">
              <tbody>
                {o.lines.map((l, i) => (
                  <tr key={i}><td>{l.description}</td><td className="num">{l.qty} × {lkr(l.unitCents)}</td><td className="num"><b>{lkr(l.qty * l.unitCents)}</b></td></tr>
                ))}
              </tbody>
            </table>
            {o.note && <p style={{ marginBottom: 0 }}><strong>Note:</strong> {o.note}</p>}
            {o.makerNote && <p style={{ marginBottom: 0 }}><strong>Workshop:</strong> {o.makerNote}</p>}
            <div className="ord-dates">
              <div><span>Ready by</span><b className={workshop && o.readyBy < today ? "late" : ""}>{o.readyBy}</b></div>
              {o.eventDate && <div><span>Event</span><b>{o.eventDate}</b></div>}
              {o.returnBy && <div><span>Back by</span><b className={o.status === "delivered" && o.returnBy < today ? "late" : ""}>{o.returnBy}</b></div>}
              <div><span>Customer</span><b>{o.buyerName}</b>{o.buyerPhone && <small>{o.buyerPhone}</small>}{o.buyerNic && <small>NIC {o.buyerNic.slice(0, 4)}•••{o.buyerNic.slice(-3)}</small>}</div>
            </div>
          </div>

          <div className="panel glass">
            <h2>Payments</h2>
            {pays.length === 0 ? <p className="meta" style={{ margin: 0 }}>No money taken yet.</p> : (
              <table className="tbl">
                <tbody>
                  {pays.map((p) => (
                    <tr key={p.id}>
                      <td>{PAY_LABEL[p.kind]}{p.kind === "deposit" && p.amountCents < 0 ? " released" : ""}<div className="meta">{fmt(p.at)} · {METHOD_LABEL[p.method]}{who(p.userId) ? ` · ${who(p.userId)}` : ""}</div>{p.note && <div className="meta">{p.note}</div>}</td>
                      <td className="num">{p.kind === "refund" ? lkr(-p.amountCents) : lkr(p.amountCents)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
            <p className="meta" style={{ marginBottom: 0 }}>Taken by {who(o.createdBy) || "—"} on {fmt(o.createdAt)}</p>
          </div>
        </div>

        <div className="panel glass">
          <h2>Money</h2>
          <div className="sum"><span>{o.kind === "rent" ? "Rent" : "Price"}</span><b>{lkr(o.totalCents)}</b></div>
          <div className="sum"><span>Paid</span><b>{lkr(m.paidCents)}</b></div>
          <div className="sum big"><span>Still due</span><b>{lkr(m.dueCents)}</b></div>
          {o.kind === "rent" && (
            <>
              <div className="sum"><span>Deposit agreed</span><b>{lkr(o.depositCents)}</b></div>
              <div className="sum"><span>Deposit held now</span><b>{lkr(m.depositHeldCents)}</b></div>
              {o.damageCents > 0 && <div className="sum"><span>Damage charged</span><b>{lkr(o.damageCents)}</b></div>}
              {o.damageNote && <p className="meta">{o.damageNote}</p>}
            </>
          )}
          <div className="ord-acts no-print">
            {o.status === "ordered" && <StepButton id={o.id} to="making" label="Start making" makerNote={o.makerNote} primary />}
            {o.status === "making" && <StepButton id={o.id} to="ready" label="Mark ready" makerNote={o.makerNote} primary />}
            {workshop && <DeliverButton id={o.id} due={m.dueCents} depositDue={m.depositDueCents} rent={o.kind === "rent"} />}
            {o.kind === "rent" && o.status === "delivered" && <ReturnButton id={o.id} held={m.depositHeldCents} />}
            {m.dueCents > 0 && o.status !== "cancelled" && <PayButton id={o.id} due={m.dueCents} />}
            {o.status === "ready" && <StepButton id={o.id} to="making" label="Back to making" makerNote={o.makerNote} />}
            {workshop && <CancelButton id={o.id} paid={m.paidCents} />}
          </div>
        </div>
      </div>
    </>
  );
}
