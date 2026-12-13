"use client";

import Link from "next/link";
import { usePos } from "@/lib/pos/client/usePos";
import { fmtTime, lkr, stateOf } from "@/lib/pos/client/derive";
import { addDays, dateOf, todayLK } from "@/lib/pos/rules";
import Icon from "../Icons";
import { greeting, longDate } from "@/lib/greet";

type Links = { punch: string; onRent: string; stock: string; stockIn: string; customers: string; set: string };
type Can = { out: boolean; in: boolean; stock: boolean; customers: boolean };

const AV = ["#b05fc9", "#d0567f", "#c77d1a", "#2f8f83", "#4a6fd1", "#7b3f8c"];
const initials = (n: string) => n.split(" ").filter(Boolean).slice(0, 2).map((w) => w[0]).join("").toUpperCase();

export default function Overview({ name, links, can }: { name: string; links: Links; can: Can }) {
  const v = usePos();
  const t = todayLK();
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

  // Complete costumes on the shelf: the fewest of any piece in the set
  const sets = v.sets
    .map((s) => {
      const parts = v.parts.filter((p) => p.setId === s.id);
      if (!parts.length) return null;
      const per = (st?: string) => Math.min(...parts.map((p) => Math.floor(items.filter((i) => i.partId === p.id && (!st || i.status === st)).length / Math.max(1, p.qtyPerSet))));
      const cat = v.catById.get(s.categoryId);
      return { s, label: `${cat?.name ?? ""} / ${s.name}`, ready: per("in_stock"), total: per() };
    })
    .filter((x): x is NonNullable<typeof x> => !!x && x.total > 0)
    .sort((a, b) => b.ready - a.ready);

  // Customers with the most bills
  const byCust = new Map<string, { n: number; cents: number }>();
  for (const r of rentals) {
    const c = byCust.get(r.customerId) ?? { n: 0, cents: 0 };
    byCust.set(r.customerId, { n: c.n + 1, cents: c.cents + r.netRentCents });
  }
  const top = [...byCust.entries()].sort((a, b) => b[1].n - a[1].n || b[1].cents - a[1].cents).slice(0, 5);
  const recent = [...rentals].sort((a, b) => b.issuedAt.localeCompare(a.issuedAt)).slice(0, 8);
  const attention = [...late, ...dueToday.filter((x) => x.s.late === 0)];

  return (
    <>
      <header className="page-head">
        <div>
          <h1>Overview</h1>
          <p>{greeting()}, {name.split(" ")[0]} · {longDate()}</p>
        </div>
        <div className="page-actions">
          {can.out && <Link className="btn" href={links.punch}><Icon name="out" size={18} /> Punch out</Link>}
          {can.in && <Link className="btn" href={`${links.punch}?tab=in`}><Icon name="in" size={18} /> Punch in</Link>}
          {can.stock && <Link className="btn ghost" href={links.stockIn}>Stock in</Link>}
        </div>
      </header>

      <div className="tiles">
        <div className="tile glass hi"><span>Pieces in stock</span><strong>{count("in_stock")}</strong><small>{items.length} pieces in total</small></div>
        <div className="tile glass"><span>Out on rent</span><strong>{out.reduce((a, x) => a + x.s.out, 0)}</strong><small>{out.length} open bills</small></div>
        <div className="tile glass"><span>Overdue pieces</span><strong className={late.length ? "neg" : ""}>{late.reduce((a, x) => a + x.s.out, 0)}</strong><small>{late.length} late bills</small></div>
        <div className="tile glass"><span>Due back today</span><strong>{dueToday.reduce((a, x) => a + x.s.out, 0)}</strong><small>{dueToday.length} bills</small></div>
        <div className="tile glass"><span>In repair</span><strong>{count("damaged")}</strong></div>
        <div className="tile glass"><span>Lost</span><strong>{count("lost")}</strong></div>
      </div>
      <div className="tiles">
        <div className="tile glass"><span>Rent taken today</span><strong>{lkr(todays.reduce((a, r) => a + r.netRentCents, 0))}</strong></div>
        <div className="tile glass"><span>Bills today</span><strong>{todays.length}</strong></div>
        <div className="tile glass"><span>Deposits held now</span><strong>{lkr(deposits)}</strong></div>
        <div className="tile glass"><span>Refunded today</span><strong>{lkr(refundToday)}</strong></div>
      </div>

      <div className="ovg two">
        <section className="card glass">
          <div className="ch"><h2>Needs attention</h2>{attention.length > 0 && <Link href={links.onRent}>On rent</Link>}</div>
          {attention.length === 0 ? (
            <p className="muted" style={{ margin: 0 }}>Nothing overdue or due today.</p>
          ) : (
            attention.slice(0, 6).map(({ r, s }) => {
              const c = v.customerById.get(r.customerId);
              return (
                <div key={r.id} className="lrow">
                  <div className="pc">
                    <div>
                      <b>{c?.name ?? "Customer"}</b>
                      <small><code>{r.billCode}</code> · {s.out} pcs still out</small>
                    </div>
                  </div>
                  {s.late > 0 ? <span className="badge late">{s.late} day{s.late > 1 ? "s" : ""} late</span> : <span className="badge today">Due today</span>}
                </div>
              );
            })
          )}
        </section>

        <section className="card glass">
          <h2>Rent taken — last 7 days</h2>
          <div className="mbars" style={{ ["--n" as string]: 7, height: 180 }}>
            {days.map((d, i) => (
              <div key={d} className="mb" title={`${d}: ${lkr(perDay[i])}`}>
                <div className="mbp"><b style={{ height: `${(perDay[i] / maxDay) * 100}%`, background: d === t ? "#0f8a57" : "#7b3f8c" }} /></div>
                <span>{new Date(`${d}T00:00:00Z`).toLocaleDateString("en-GB", { weekday: "short", timeZone: "UTC" })}</span>
              </div>
            ))}
          </div>
          <p className="muted" style={{ margin: "10px 0 0", fontSize: 14 }}>Week total {lkr(perDay.reduce((a, b) => a + b, 0))}</p>
        </section>

        <section className="card glass">
          <div className="ch"><h2>Full costumes ready to rent</h2>{can.stock && <Link href={links.stock}>Stock hub</Link>}</div>
          {sets.length === 0 ? (
            <p className="muted" style={{ margin: 0 }}>No complete costume sets in stock yet.</p>
          ) : (
            sets.slice(0, 8).map((x) => (
              <div key={x.s.id} className="lrow">
                <div className="pc">
                  {x.s.photoId ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={`/api/media/${x.s.photoId}`} alt="" className="th" />
                  ) : (
                    <span className="th ph">{v.catById.get(x.s.categoryId)?.code}</span>
                  )}
                  {can.stock ? <Link href={`${links.set}${x.s.id}`}>{x.label}</Link> : <span>{x.label}</span>}
                </div>
                <div className="pc" style={{ minWidth: 150 }}>
                  <div className="prog" style={{ width: 90, margin: 0 }}><i style={{ width: `${(x.ready / x.total) * 100}%` }} /></div>
                  <b className="num">{x.ready}</b><span className="muted">/ {x.total}</span>
                </div>
              </div>
            ))
          )}
        </section>

        <section className="card glass">
          <div className="ch"><h2>Top customers</h2>{can.customers && top.length > 0 && <Link href={links.customers}>All customers</Link>}</div>
          {top.length === 0 ? (
            <p className="muted" style={{ margin: 0 }}>No customers yet.</p>
          ) : (
            top.map(([id, x], i) => {
              const c = v.customerById.get(id);
              return (
                <div key={id} className="lrow">
                  <div className="pc">
                    <span className="av" style={{ background: AV[i % AV.length] }}>{initials(c?.name ?? "?")}</span>
                    <div><b>{c?.name ?? "Customer"}</b><small>{x.n} bill{x.n > 1 ? "s" : ""}</small></div>
                  </div>
                  <b className="num">{lkr(x.cents)}</b>
                </div>
              );
            })
          )}
        </section>
      </div>

      <section className="card glass" style={{ overflowX: "auto", marginTop: 18 }}>
        <h2>Latest bills</h2>
        {recent.length === 0 ? (
          <p className="muted" style={{ margin: 0 }}>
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
      </section>
    </>
  );
}
