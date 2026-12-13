"use client";

import Link from "next/link";
import { usePos } from "@/lib/pos/client/usePos";
import { fmtTime, lkr, stateOf } from "@/lib/pos/client/derive";
import { dateOf, todayLK } from "@/lib/pos/rules";

export default function Overview({ links }: { links: { punch: string; onRent: string; stock: string; customers: string } }) {
  const v = usePos();
  const t = todayLK();
  const open = v.rentals.filter((r) => r.status !== "settled").map((r) => ({ r, s: stateOf(r) }));
  const todays = v.rentals.filter((r) => dateOf(r.issuedAt) === t);
  const ready = v.items.filter((i) => i.status === "in_stock").length;
  const repair = v.items.filter((i) => i.status === "damaged").length;
  const recent = [...v.rentals].sort((a, b) => b.issuedAt.localeCompare(a.issuedAt)).slice(0, 8);

  if (!v.ready) return <div className="empty glass"><strong>Loading the counter…</strong></div>;
  return (
    <>
      <div className="quick" style={{ marginTop: 0, marginBottom: 16 }}>
        <Link className="btn" href={links.punch}>⇢ Punch out (issue)</Link>
        <Link className="btn" href={`${links.punch}?tab=in`}>⇠ Punch in (return)</Link>
        <Link className="btn ghost" href={links.onRent}>On rent</Link>
      </div>
      <div className="tiles">
        <div className="tile glass"><span>Issued today</span><strong>{todays.length}</strong><small>{lkr(todays.reduce((a, r) => a + r.netRentCents, 0))} rent</small></div>
        <div className="tile glass"><span>Pieces out now</span><strong>{open.reduce((a, x) => a + x.s.out, 0)}</strong><small>{open.length} open bills</small></div>
        <div className="tile glass"><span>Late bills</span><strong className={open.some((x) => x.s.out && x.s.late) ? "neg" : ""}>{open.filter((x) => x.s.out && x.s.late > 0).length}</strong><small>{open.filter((x) => x.s.out && x.r.dueDate === t).length} due back today</small></div>
        <div className="tile glass"><span>Ready on the shelf</span><strong>{ready}</strong><small>{repair ? `${repair} need repair` : `${v.items.length} pieces in total`}</small></div>
        <div className="tile glass"><span>Customers</span><strong>{v.customers.length}</strong></div>
      </div>
      <div className="card glass" style={{ overflowX: "auto" }}>
        <h2>Latest bills</h2>
        {recent.length === 0 ? (
          <p style={{ margin: 0, color: "var(--muted)" }}>
            No bills yet. {v.items.length === 0 ? <>Add costumes and print QR labels in the <Link href={links.stock}>Stock hub</Link> first.</> : "Start with Punch out."}
          </p>
        ) : (
          <table className="tbl">
            <tbody>
              {recent.map((r) => {
                const s = stateOf(r);
                return (
                  <tr key={r.id}>
                    <td><code>{r.billCode}</code></td>
                    <td>{v.customerById.get(r.customerId)?.name}</td>
                    <td className="meta">{fmtTime(r.issuedAt)}</td>
                    <td>{r.items.length} pcs</td>
                    <td className="num">{lkr(r.netRentCents)}</td>
                    <td>{r.pending ? <span className="badge pending">Not synced</span> : r.status === "settled" ? <span className="badge ok">Settled</span> : s.out ? (s.late ? <span className="badge late">{s.late}d late</span> : <span className="badge today">Out</span>) : <span className="badge pending">To settle</span>}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>
    </>
  );
}
