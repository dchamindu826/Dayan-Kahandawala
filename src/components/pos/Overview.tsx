"use client";

import Link from "next/link";
import { usePos } from "@/lib/pos/client/usePos";
import { fmtTime, lkr, stateOf } from "@/lib/pos/client/derive";
import { addDays, dateOf, todayLK } from "@/lib/pos/rules";
import { useState } from "react";
import { dayMonthYear, weekday } from "@/lib/greet";
import Icon from "../Icons";

type Links = { punch: string; onRent: string; stock: string; stockIn: string; items: string; customers: string; set: string; sell: string };
type Can = { out: boolean; in: boolean; stock: boolean; customers: boolean; sell: boolean };

const initials = (n: string) => n.split(" ").filter(Boolean).slice(0, 2).map((w) => w[0]).join("").toUpperCase();

export default function Overview({ links, can }: { links: Links; can: Can }) {
  const v = usePos();
  const t = todayLK();
  const [picked, setPicked] = useState<string | null>(null);
  if (!v.ready) return <div className="empty glass"><strong>Loading the counter…</strong></div>;

  const inBranch = <T extends { branchId: string | null }>(x: T) => !v.branchId || !x.branchId || x.branchId === v.branchId;
  const items = v.items.filter(inBranch);
  const rentals = v.rentals.filter(inBranch);
  const open = rentals.filter((r) => r.status !== "settled").map((r) => ({ r, s: stateOf(r) }));
  const out = open.filter((x) => x.s.out > 0);
  const late = out.filter((x) => x.s.late > 0).sort((a, b) => b.s.late - a.s.late);
  const dueToday = out.filter((x) => x.r.dueDate === t);
  const count = (st: string) => items.filter((i) => i.status === st).length;
  const todays = rentals.filter((r) => dateOf(r.issuedAt) === t);
  const refundToday = rentals.filter((r) => r.settledAt && dateOf(r.settledAt) === t).reduce((a, r) => a + (r.settlement?.refundCents ?? 0), 0);
  const deposits = open.reduce((a, x) => a + x.r.depositCents, 0);

  // Rent taken on each of the last 7 days
  const days = Array.from({ length: 7 }, (_, i) => addDays(t, i - 6));
  const perDay = days.map((d) => rentals.filter((r) => dateOf(r.issuedAt) === d).reduce((a, r) => a + r.netRentCents, 0));
  const maxDay = Math.max(1, ...perDay);

  // Complete costumes on the shelf: the fewest of any piece in the set decides
  const sets = v.sets
    .map((s) => {
      const parts = v.parts.filter((p) => p.setId === s.id);
      if (!parts.length) return null;
      const rows = parts.map((p) => {
        const mine = items.filter((i) => i.partId === p.id);
        const q = Math.max(1, p.qtyPerSet);
        return { id: p.id, name: p.name, ready: Math.floor(mine.filter((i) => i.status === "in_stock").length / q), total: Math.floor(mine.length / q) };
      });
      const cat = v.catById.get(s.categoryId);
      return { s, cat: cat?.name ?? "", code: `${cat?.code ?? ""}-${s.code}`, rows, ready: Math.min(...rows.map((r) => r.ready)), total: Math.min(...rows.map((r) => r.total)) };
    })
    .filter((x): x is NonNullable<typeof x> => !!x && x.total > 0)
    .sort((a, b) => Number(!!b.s.photoId) - Number(!!a.s.photoId) || b.ready - a.ready);
  const cur = sets.find((x) => x.s.id === picked) ?? sets[0];

  // Customers with the most bills
  const byCust = new Map<string, { n: number; cents: number }>();
  for (const r of rentals) {
    const c = byCust.get(r.customerId) ?? { n: 0, cents: 0 };
    byCust.set(r.customerId, { n: c.n + 1, cents: c.cents + r.netRentCents });
  }
  const top = [...byCust.entries()].sort((a, b) => b[1].n - a[1].n || b[1].cents - a[1].cents);
  const best = top[0] ? { c: v.customerById.get(top[0][0]), ...top[0][1] } : null;
  const recent = [...rentals].sort((a, b) => b.issuedAt.localeCompare(a.issuedAt)).slice(0, 8);
  const attention = [...late, ...dueToday.filter((x) => x.s.late === 0)];
  const branchName = v.branches.find((b) => b.id === v.branchId)?.name;
  const latePieces = late.reduce((a, x) => a + x.s.out, 0);
  const outPieces = out.reduce((a, x) => a + x.s.out, 0);
  const rentToday = todays.reduce((a, r) => a + r.netRentCents, 0);
  const salesToday = v.sales.filter((s) => inBranch(s) && !s.voidedAt && dateOf(s.soldAt) === t);
  const soldToday = salesToday.reduce((a, s) => a + s.totalCents, 0);

  return (
    <>
      <header className="bhead">
        <div>
          <h1>Counter, {weekday()}</h1>
          <p>{dayMonthYear()}{branchName ? `, ${branchName}` : ""}</p>
        </div>
        <div className="pills">
          <span className="pill"><b>{count("in_stock")}</b> on the shelf</span>
          <span className="pill"><b>{outPieces}</b> out with dancers</span>
          <span className="pill"><b>{count("damaged")}</b> in repair</span>
          <span className="pill"><b>{count("lost")}</b> lost</span>
        </div>
      </header>

      {sets.length > 0 && (
        <div className="pills" style={{ marginBottom: 14 }}>
          <span style={{ fontSize: 20, fontWeight: 800, fontStretch: "85%", marginRight: 6 }}>Costumes ready today</span>
          {sets.slice(0, 6).map((x) => (
            <button key={x.s.id} type="button" className={`pill${x.s.id === cur?.s.id ? " on" : ""}`} onClick={() => setPicked(x.s.id)}>
              {x.cat.split(" ")[0]} {x.s.code}
            </button>
          ))}
        </div>
      )}

      <div className="bento">
        <section className="bt photo r2">
          {cur?.s.photoId ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={`/api/media/${cur.s.photoId}`} alt={cur.s.name} />
          ) : (
            <span className="ph">{cur?.code ?? "No sets yet"}</span>
          )}
          {cur && (
            <div className="cap">
              <div><b>{cur.cat}</b><small>{cur.s.name}</small></div>
              <span className="ring" title="Full sets ready">{cur.ready}</span>
            </div>
          )}
        </section>

        <section className="bt soft r2">
          <h2>{cur ? "Pieces in this set" : "Costume sets"}</h2>
          {cur ? (
            <>
              {cur.rows.map((r) => (
                <div key={r.id} className="partbar">
                  <div><b>{r.name}</b><span>{r.ready} of {r.total}</span></div>
                  <div className="track"><i className={r.ready === cur.ready && cur.rows.some((o) => o.ready !== r.ready) ? "low" : ""} style={{ width: `${r.total ? (r.ready / r.total) * 100 : 0}%` }} /></div>
                </div>
              ))}
              <small className="muted">{cur.ready} full set{cur.ready === 1 ? "" : "s"} can go out now. The piece with the fewest on the shelf decides.</small>
              {can.stock && <Link className="btn" href={`${links.set}${cur.s.id}`} style={{ marginTop: "auto" }}>Open in the stock hub</Link>}
            </>
          ) : (
            <p className="muted">Add costume sets and print QR labels in the stock hub first.</p>
          )}
        </section>

        <Link className="bt dark" href={links.onRent} style={{ flexDirection: "row", alignItems: "center", gap: 16 }}>
          <span className={`donut${late.length ? "" : " ok"}`}>{late.length}</span>
          <span style={{ display: "grid", gap: 4 }}>
            <b style={{ fontSize: 22, fontWeight: 800, fontStretch: "85%" }}>late bill{late.length === 1 ? "" : "s"}</b>
            <small>{late.length ? `Oldest ${late[0].s.late} days, ${latePieces} pieces out.` : "Nothing is late."} {dueToday.length} due back today.</small>
          </span>
        </Link>

        <section className="bt sun r-bl" style={{ justifyContent: "space-between" }}>
          <b style={{ fontSize: 15 }}>Taken today</b>
          <span className="big">{lkr(rentToday + soldToday)}</span>
          <small>{todays.length} bill{todays.length === 1 ? "" : "s"}{salesToday.length ? ` · ${salesToday.length} sale${salesToday.length === 1 ? "" : "s"} ${lkr(soldToday)}` : ""}</small>
        </section>

        <section className="bt line c2">
          <div className="ch"><h2>Rent this week</h2><span className="muted" style={{ fontSize: 14 }}>{lkr(perDay.reduce((a, b) => a + b, 0))} in 7 days</span></div>
          <div className="wk">
            {days.map((d, i) => (
              <div key={d} className={d === t ? "now" : ""} title={`${d}: ${lkr(perDay[i])}`}>
                <div className="bp"><i style={{ height: `${Math.max(2, (perDay[i] / maxDay) * 100)}%` }} /></div>
                {new Date(`${d}T00:00:00Z`).toLocaleDateString("en-GB", { weekday: "short", timeZone: "UTC" })}
              </div>
            ))}
          </div>
        </section>

        <section className="bt mag c2">
          <div className="acts4">
            {can.out && <Link className="act" href={links.punch}><span><Icon name="out" size={32} /></span>Punch out</Link>}
            {can.in && <Link className="act" href={`${links.punch}?tab=in`}><span><Icon name="in" size={32} /></span>Punch in</Link>}
            {can.stock && <Link className="act" href={links.stockIn}><span><Icon name="plus" size={32} /></span>Stock in</Link>}
            {can.sell && <Link className="act" href={links.sell}><span><Icon name="tag" size={32} /></span>Sell</Link>}
            {can.stock && !can.sell && <Link className="act" href={links.items}><span><Icon name="qr" size={32} /></span>Find a piece</Link>}
            {!can.stock && <Link className="act" href={links.onRent}><span><Icon name="clock" size={32} /></span>On rent</Link>}
          </div>
        </section>

        <section className="bt soft" style={{ justifyContent: "space-between" }}>
          <div className="ch"><h2>Best customers</h2>{can.customers && <Link href={links.customers}>All</Link>}</div>
          <div className="avs">
            {top.slice(0, 3).map(([id]) => <span key={id}>{initials(v.customerById.get(id)?.name ?? "?")}</span>)}
            {top.length > 3 && <span>+{top.length - 3}</span>}
          </div>
          <small className="muted">{best ? `${best.c?.name ?? "A customer"} leads with ${best.n} bill${best.n === 1 ? "" : "s"}, ${lkr(best.cents)}` : "No customers yet."}</small>
        </section>

        <section className="bt dark r-tl" style={{ justifyContent: "flex-end", gap: 4 }}>
          <small>Deposits held now</small>
          <span className="big">{lkr(deposits)}</span>
          <small>Refunded today {lkr(refundToday)}</small>
        </section>
      </div>

      <div className="ovg">
        <section className="blk">
          <div className="ch"><h2>Late and due back</h2>{attention.length > 0 && <Link href={links.onRent}>All on rent</Link>}</div>
          {attention.length === 0 ? (
            <p className="muted">Nothing is late or due back today.</p>
          ) : (
            attention.slice(0, 6).map(({ r, s }) => {
              const c = v.customerById.get(r.customerId);
              return (
                <div key={r.id} className="orow">
                  {s.late > 0 ? <span className="day">{s.late}d</span> : <span className="day t">Today</span>}
                  <div>
                    <b>{c?.name ?? "Customer"}</b>
                    <small>{r.billCode}, {s.out} pieces still out{c?.phone ? `, ${c.phone}` : ""}</small>
                  </div>
                  <Link className="btn ghost sm" href={links.onRent}>Open</Link>
                </div>
              );
            })
          )}
        </section>

        <section className="blk" style={{ overflowX: "auto" }}>
          <h2>Latest bills</h2>
          {recent.length === 0 ? (
            <p className="muted">No bills yet. {v.items.length === 0 ? <>Add costumes and print QR labels in the <Link href={links.stock}>stock hub</Link> first.</> : "Start with Punch out."}</p>
          ) : (
            <table className="tbl">
              <tbody>
                {recent.map((r) => {
                  const st = stateOf(r);
                  return (
                    <tr key={r.id}>
                      <td><code>{r.billCode}</code></td>
                      <td>{v.customerById.get(r.customerId)?.name}<div className="meta">{fmtTime(r.issuedAt)}, {r.items.length} pieces</div></td>
                      <td className="num">{lkr(r.netRentCents)}</td>
                      <td>{r.pending ? <span className="badge pending">Not synced</span> : r.status === "settled" ? <span className="badge">Settled</span> : st.out ? (st.late ? <span className="badge late">{st.late}d late</span> : <span className="badge today">Out</span>) : <span className="badge pending">To settle</span>}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </section>
      </div>
    </>
  );
}
