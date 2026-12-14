"use client";

import Link from "next/link";
import { usePos } from "@/lib/pos/client/usePos";
import { fmtTime, lkr, stateOf } from "@/lib/pos/client/derive";
import { addDays, dateOf, todayLK } from "@/lib/pos/rules";
import { dayMonthYear, weekday } from "@/lib/greet";
import { Band, Minis } from "../Blocks";

type Links = { punch: string; onRent: string; stock: string; stockIn: string; customers: string; set: string };
type Can = { out: boolean; in: boolean; stock: boolean; customers: boolean };

const initials = (n: string) => n.split(" ").filter(Boolean).slice(0, 2).map((w) => w[0]).join("").toUpperCase();

export default function Overview({ links, can }: { links: Links; can: Can }) {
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

  const branchName = v.branches.find((b) => b.id === v.branchId)?.name;
  const latePieces = late.reduce((a, x) => a + x.s.out, 0);
  return (
    <>
      <Band
        title={`Counter, ${weekday()}`}
        sub={`${dayMonthYear()}${branchName ? `, ${branchName}` : ""}`}
        actions={
          <>
            {can.out && <Link className="btn sun" href={links.punch}>Punch out</Link>}
            {can.in && <Link className="btn" href={`${links.punch}?tab=in`}>Punch in</Link>}
            {can.stock && <Link className="btn ghost" href={links.stockIn}>Stock in</Link>}
          </>
        }
        nums={[
          { value: count("in_stock"), label: "pieces on the shelf", hint: `of ${items.length} pieces` },
          { value: out.reduce((a, x) => a + x.s.out, 0), label: "out with dancers", hint: `${out.length} open bills` },
          { value: late.length, label: "late bills", hint: `${latePieces} pieces overdue`, sun: late.length > 0 },
          { value: lkr(todays.reduce((a, r) => a + r.netRentCents, 0)), label: "rent taken today", hint: `${todays.length} bill${todays.length === 1 ? "" : "s"} today` },
        ]}
      />
      <Minis
        items={[
          { value: dueToday.length, label: "bills due back today" },
          { value: count("damaged"), label: "pieces in repair" },
          { value: count("lost"), label: "pieces lost" },
          { value: lkr(deposits), label: "deposits held now" },
          { value: lkr(refundToday), label: "refunded today" },
        ]}
      />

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

        <section className="blk">
          <div className="ch"><h2>Full sets on the shelf</h2>{can.stock && <Link href={links.stock}>Stock hub</Link>}</div>
          {sets.length === 0 ? (
            <p className="muted">No complete costume sets in stock yet.</p>
          ) : (
            sets.slice(0, 6).map((x) => {
              const body = (
                <>
                  {x.s.photoId ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={`/api/media/${x.s.photoId}`} alt="" />
                  ) : (
                    <span className="ph">{v.catById.get(x.s.categoryId)?.code}</span>
                  )}
                  <div>
                    <b>{v.catById.get(x.s.categoryId)?.name}</b>
                    <small>{x.s.name}, {x.ready} of {x.total} ready</small>
                    <div className={`meter${x.total > 12 ? " long" : ""}`}>
                      {Array.from({ length: Math.min(x.total, 24) }, (_, i) => <i key={i} className={i < x.ready ? "f" : ""} />)}
                    </div>
                  </div>
                  <em>{x.ready}</em>
                </>
              );
              return can.stock ? <Link key={x.s.id} className="setrow" href={`${links.set}${x.s.id}`}>{body}</Link> : <div key={x.s.id} className="setrow">{body}</div>;
            })
          )}
        </section>

        <section className="blk">
          <h2>Rent this week</h2>
          <div className="wk">
            {days.map((d, i) => (
              <div key={d} className={d === t ? "now" : ""} title={`${d}: ${lkr(perDay[i])}`}>
                <div className="bp"><i style={{ height: `${(perDay[i] / maxDay) * 100}%` }} /></div>
                {new Date(`${d}T00:00:00Z`).toLocaleDateString("en-GB", { weekday: "short", timeZone: "UTC" })}
              </div>
            ))}
          </div>
          <p className="muted" style={{ margin: "10px 0 0" }}>Last 7 days: {lkr(perDay.reduce((a, b) => a + b, 0))}</p>
        </section>

        <section className="blk">
          <div className="ch"><h2>Best customers</h2>{can.customers && top.length > 0 && <Link href={links.customers}>All customers</Link>}</div>
          {top.length === 0 ? (
            <p className="muted">No customers yet.</p>
          ) : (
            top.map(([id, x]) => {
              const c = v.customerById.get(id);
              return (
                <div key={id} className="orow">
                  <span className="av">{initials(c?.name ?? "?")}</span>
                  <div><b>{c?.name ?? "Customer"}</b><small>{x.n} bill{x.n > 1 ? "s" : ""}</small></div>
                  <b className="num">{lkr(x.cents)}</b>
                </div>
              );
            })
          )}
        </section>
      </div>

      <section className="card glass" style={{ overflowX: "auto", marginTop: 28 }}>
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
