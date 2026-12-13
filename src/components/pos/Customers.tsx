"use client";

import { useMemo, useState } from "react";
import { normNic, validNic } from "@/lib/pos/rules";
import { saveCustomer, type Customer } from "@/lib/pos/client/store";
import { usePos } from "@/lib/pos/client/usePos";
import { fmtDay, lkr, loyaltyOf, stateOf } from "@/lib/pos/client/derive";
import { normalizePhone } from "@/lib/phone";

export default function Customers({ canEdit }: { canEdit: boolean }) {
  const v = usePos();
  const [q, setQ] = useState("");
  const [sel, setSel] = useState<string | null>(null);
  const list = useMemo(() => {
    const s = q.trim().toLowerCase();
    return v.customers
      .filter((c) => !s || [c.name, c.phone, c.nic].some((t) => String(t ?? "").toLowerCase().includes(s)))
      .map((c) => ({ c, ...loyaltyOf(v, c) }))
      .sort((a, b) => b.points - a.points || a.c.name.localeCompare(b.c.name));
  }, [v, q]);
  const cur = sel ? v.customerByNic.get(sel) : undefined;

  return (
    <div className="pos-grid">
      <div className="panel glass" style={{ overflowX: "auto" }}>
        <input className="input" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search name, mobile or NIC" style={{ marginBottom: 10 }} />
        <table className="tbl">
          <thead><tr><th>Customer</th><th>Tier</th><th style={{ textAlign: "right" }}>Points</th><th style={{ textAlign: "right" }}>Bills</th><th style={{ textAlign: "right" }}>Out now</th></tr></thead>
          <tbody>
            {list.length === 0 && <tr><td colSpan={5} style={{ color: "var(--muted)" }}>{v.customers.length ? "No match." : "Customers are added automatically when you issue a bill."}</td></tr>}
            {list.slice(0, 200).map(({ c, points, tier, rentals }) => (
              <tr key={c.nic} style={{ cursor: "pointer", background: sel === c.nic ? "rgba(123,63,140,.06)" : undefined }} onClick={() => setSel(c.nic)}>
                <td><strong>{c.name}</strong><div className="meta">{c.phone ?? "no phone"}{c.fbFollower ? " · FB follower" : ""}</div></td>
                <td>{tier ? <span className="tier">{tier.name}</span> : "—"}</td>
                <td className="num">{points}</td>
                <td className="num">{rentals.length}</td>
                <td className="num">{rentals.reduce((a, r) => a + stateOf(r).out, 0) || ""}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="panel glass">{cur ? <Detail key={cur.nic} c={cur} canEdit={canEdit} /> : <p style={{ color: "var(--muted)", margin: 0 }}>Pick a customer to see their bills and points.</p>}</div>
    </div>
  );
}

function Detail({ c, canEdit }: { c: Customer; canEdit: boolean }) {
  const v = usePos();
  const l = loyaltyOf(v, c);
  const [edit, setEdit] = useState(false);
  const [f, setF] = useState({ nic: c.nic, name: c.name, phone: c.phone ?? "", fb: c.fbFollower, notes: c.notes ?? "" });
  const [err, setErr] = useState("");
  function save() {
    if (!validNic(f.nic)) return setErr("Enter a valid NIC");
    if (normNic(f.nic) !== c.nic) return setErr("The NIC can't be changed here");
    if (f.name.trim().length < 2) return setErr("Enter the name");
    if (f.phone && !normalizePhone(f.phone)) return setErr("Enter a valid mobile number");
    saveCustomer({ nic: c.nic, name: f.name.trim(), phone: normalizePhone(f.phone), fbFollower: f.fb, notes: f.notes.trim() || null });
    setEdit(false);
    setErr("");
  }
  return (
    <>
      <h2 style={{ marginBottom: 4 }}>{c.name} {l.tier && <span className="tier">{l.tier.name}</span>}</h2>
      <div className="meta">NIC {c.nic} · {c.phone ?? "no phone"}{c.fbFollower ? " · FB follower" : ""}{c.local ? " · not synced yet" : ""}</div>
      {c.notes && <p style={{ fontSize: 14 }}>{c.notes}</p>}
      <div className="tiles" style={{ marginTop: 12 }}>
        <div className="tile glass"><span>Points</span><strong>{l.points}</strong><small>{l.next ? `${l.next.minPoints - l.points} to ${l.next.name}` : "Top tier"}</small></div>
        <div className="tile glass"><span>Bills</span><strong>{l.rentals.length}</strong></div>
      </div>
      {l.tier?.benefit && l.tier.benefit !== "—" && <p className="meta">Tier benefit: {l.tier.benefit}</p>}
      {canEdit && !edit && <button type="button" className="btn ghost sm" onClick={() => setEdit(true)}>Edit details</button>}
      {edit && (
        <div className="form-grid" style={{ marginTop: 10 }}>
          <label className="field"><span>Name</span><input className="input" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></label>
          <label className="field"><span>Mobile</span><input className="input" value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} /></label>
          <label className="check full" style={{ width: "fit-content" }}><input type="checkbox" checked={f.fb} onChange={(e) => setF({ ...f, fb: e.target.checked })} /> Follows our Facebook page</label>
          <label className="field full"><span>Notes</span><input className="input" value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} /></label>
          {err && <div className="alert full">{err}</div>}
          <div className="quick full"><button type="button" className="btn" onClick={save}>Save</button><button type="button" className="btn ghost" onClick={() => setEdit(false)}>Cancel</button></div>
        </div>
      )}
      <h3 style={{ fontSize: 15, margin: "18px 0 6px" }}>Bills</h3>
      <table className="tbl">
        <tbody>
          {l.rentals.map((r) => {
            const s = stateOf(r);
            return (
              <tr key={r.id}>
                <td><code>{r.billCode}</code></td>
                <td>{fmtDay(r.outDate)}<div className="meta">{r.items.length} pcs · {lkr(r.netRentCents)}</div></td>
                <td>{r.status === "settled" ? <span className="badge ok">Settled</span> : s.out ? (s.late ? <span className="badge late">{s.late}d late</span> : <span className="badge today">{s.out} out</span>) : <span className="badge pending">To settle</span>}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
      {l.ledger.length > 0 && (
        <>
          <h3 style={{ fontSize: 15, margin: "18px 0 6px" }}>Points</h3>
          <table className="tbl">
            <tbody>
              {l.ledger.map((x, i) => (
                <tr key={i}><td><code>{x.billCode}</code></td><td>{x.label}</td><td className={`num ${x.points < 0 ? "neg" : ""}`}>{x.points > 0 ? "+" : ""}{x.points}</td></tr>
              ))}
            </tbody>
          </table>
        </>
      )}
    </>
  );
}
