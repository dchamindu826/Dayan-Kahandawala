"use client";

import Link from "next/link";
import { useState } from "react";
import { usePos } from "@/lib/pos/client/usePos";
import { describe, fmtDay, lkr, stateOf } from "@/lib/pos/client/derive";
import { todayLK } from "@/lib/pos/rules";

type F = "all" | "late" | "today" | "back";

export default function OnRent({ punchHref }: { punchHref: string }) {
  const v = usePos();
  const [f, setF] = useState<F>("all");
  const t = todayLK();
  const rows = v.rentals
    .filter((r) => r.status !== "settled")
    .map((r) => ({ r, s: stateOf(r), c: v.customerById.get(r.customerId) }))
    .sort((a, b) => b.s.late - a.s.late || a.r.dueDate.localeCompare(b.r.dueDate));
  const counts = {
    all: rows.length,
    late: rows.filter((x) => x.s.out && x.s.late > 0).length,
    today: rows.filter((x) => x.s.out && x.r.dueDate === t).length,
    back: rows.filter((x) => !x.s.out).length,
  };
  const shown = rows.filter((x) => (f === "late" ? x.s.out && x.s.late > 0 : f === "today" ? x.s.out && x.r.dueDate === t : f === "back" ? !x.s.out : true));
  const pieces = rows.reduce((a, x) => a + x.s.out, 0);
  const held = rows.reduce((a, x) => a + x.r.depositCents, 0);

  return (
    <>
      <div className="tiles">
        <div className="tile glass"><span>Pieces out now</span><strong>{pieces}</strong><small>on {counts.all} open bill{counts.all === 1 ? "" : "s"}</small></div>
        <div className="tile glass"><span>Late</span><strong className={counts.late ? "neg" : ""}>{counts.late}</strong><small>bills past their return date</small></div>
        <div className="tile glass"><span>Due back today</span><strong>{counts.today}</strong></div>
        <div className="tile glass"><span>Deposits held</span><strong>{lkr(held)}</strong><small>refundable on settlement</small></div>
      </div>
      <div className="seg" style={{ width: "fit-content", marginBottom: 12 }}>
        {(["all", "late", "today", "back"] as F[]).map((k) => (
          <button key={k} type="button" className={f === k ? "on" : ""} onClick={() => setF(k)}>
            {{ all: "All open", late: "Late", today: "Due today", back: "All back — settle" }[k]} ({counts[k]})
          </button>
        ))}
      </div>
      <div className="card glass" style={{ padding: 6, overflowX: "auto" }}>
        <table className="tbl">
          <thead><tr><th>Bill</th><th>Customer</th><th>Pieces still out</th><th>Out</th><th>Due</th><th>State</th><th /></tr></thead>
          <tbody>
            {shown.length === 0 && <tr><td colSpan={7} style={{ color: "var(--muted)" }}>Nothing here.</td></tr>}
            {shown.map(({ r, s, c }) => (
              <tr key={r.id}>
                <td><code>{r.billCode}</code>{r.pending && <div className="meta">not synced yet</div>}</td>
                <td>{c?.name}<div className="meta">{c?.phone ?? "no phone"}</div></td>
                <td style={{ maxWidth: 320 }}>
                  <div className="codes" style={{ marginTop: 0 }}>
                    {r.items.filter((l) => !l.returnedAt && !l.missing).slice(0, 8).map((l) => {
                      const it = v.itemById.get(l.itemId);
                      return <span key={l.itemId} className="code-chip out" title={describe(v, it).name}>{it?.code}</span>;
                    })}
                    {s.out > 8 && <span className="meta">+{s.out - 8} more</span>}
                    {!s.out && <span className="meta">All back</span>}
                  </div>
                </td>
                <td style={{ whiteSpace: "nowrap" }}>{fmtDay(r.outDate)}</td>
                <td style={{ whiteSpace: "nowrap" }}>{fmtDay(r.dueDate)}</td>
                <td>{!s.out ? <span className="badge pending">Settle deposit</span> : s.late > 0 ? <span className="badge late">{s.late} day{s.late > 1 ? "s" : ""} late</span> : r.dueDate === t ? <span className="badge today">Due today</span> : <span className="badge ok">On time</span>}</td>
                <td style={{ textAlign: "right" }}><Link className="btn ghost sm" href={`${punchHref}?tab=in&bill=${r.billCode}`}>Open</Link></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
