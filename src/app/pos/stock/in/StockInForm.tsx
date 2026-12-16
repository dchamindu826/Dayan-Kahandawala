"use client";

import { useActionState, useEffect, useMemo, useState } from "react";
import { keepValues } from "@/lib/keep-form";
import { useRouter } from "next/navigation";
import { stockIn, type StockResult } from "../actions";
import { PhotoInput } from "../StockForms";

type Part = { id: string; name: string; code: string; qtyPerSet: number; valueCents: number; lastNo: number };
type Group = { id: string; label: string; prefix: string; parts: Part[] };
type Line = { qty: string; cost: string };

const rs = (c: number) => `Rs. ${(c / 100).toLocaleString("en-LK", { maximumFractionDigits: 2 })}`;
const cents = (v: string) => {
  const n = Number(String(v).replace(/[,\s]/g, ""));
  return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) : NaN;
};

export default function StockInForm({ groups, branches, initialGroup, labelsBase }: { groups: Group[]; branches: { id: string; name: string }[]; initialGroup?: string; labelsBase: string }) {
  const [gid, setGid] = useState(groups.some((g) => g.id === initialGroup) ? initialGroup! : groups[0].id);
  const g = groups.find((x) => x.id === gid)!;
  const [lines, setLines] = useState<Record<string, Line>>({});
  const [state, action, pending] = useActionState<StockResult, FormData>(stockIn, undefined);
  const router = useRouter();

  useEffect(() => {
    if (state?.ok && state.id) router.push(`${labelsBase}${state.id}`);
  }, [state, router, labelsBase]);

  const line = (p: Part): Line => lines[p.id] ?? { qty: "", cost: String(p.valueCents / 100 || "") };
  const set = (p: Part, k: keyof Line, v: string) => setLines((L) => ({ ...L, [p.id]: { ...line(p), [k]: v } }));
  const fullSets = (n: number) => setLines((L) => Object.fromEntries([...Object.entries(L), ...g.parts.map((p) => [p.id, { ...line(p), qty: n ? String(n * p.qtyPerSet) : "" }])]));

  const payload = useMemo(
    () =>
      g.parts
        .map((p) => ({ partId: p.id, qty: Number(line(p).qty) || 0, costCents: cents(line(p).cost || "0") }))
        .filter((l) => l.qty > 0),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [g, lines],
  );
  const bad = payload.some((l) => Number.isNaN(l.costCents) || !Number.isInteger(l.qty));
  const pieces = payload.reduce((a, l) => a + l.qty, 0);
  const total = payload.reduce((a, l) => a + l.qty * (l.costCents || 0), 0);

  return (
    <form onSubmit={keepValues(action)} className="card glass" noValidate>
      <input type="hidden" name="lines" value={JSON.stringify(payload)} />
      <div className="form-grid" style={{ gridTemplateColumns: "2fr 1fr" }}>
        <label className="field">
          <span>Costume set or jewellery</span>
          <select className="input" value={gid} onChange={(e) => { setGid(e.target.value); setLines({}); }}>
            {groups.map((x) => <option key={x.id} value={x.id}>{x.label}</option>)}
          </select>
        </label>
        {gid !== "pool" ? (
          <label className="field">
            <span>Quick fill: full sets</span>
            <input className="input" type="number" min={0} max={100} placeholder="e.g. 6" onChange={(e) => fullSets(Math.max(0, Number(e.target.value) || 0))} />
          </label>
        ) : <div />}
      </div>

      <table className="tbl" style={{ marginTop: 14 }}>
        <thead><tr><th>Piece</th><th>Next QR code</th><th style={{ width: 120 }}>Quantity</th><th style={{ width: 160 }}>Cost each (Rs.)</th><th style={{ textAlign: "right" }}>Line total</th></tr></thead>
        <tbody>
          {g.parts.map((p) => {
            const l = line(p);
            const q = Number(l.qty) || 0;
            const c = cents(l.cost || "0");
            return (
              <tr key={p.id}>
                <td><strong>{p.name}</strong>{gid !== "pool" && <div className="meta">{p.qtyPerSet} per set</div>}</td>
                <td><code>{g.prefix}-{p.code}-{String(p.lastNo + 1).padStart(3, "0")}</code>{q > 1 && <span className="meta"> … {String(p.lastNo + q).padStart(3, "0")}</span>}</td>
                <td><input className="input" style={{ height: 38 }} type="number" min={0} max={500} value={l.qty} onChange={(e) => set(p, "qty", e.target.value)} aria-label={`${p.name} quantity`} /></td>
                <td><input className="input" style={{ height: 38 }} inputMode="decimal" value={l.cost} onChange={(e) => set(p, "cost", e.target.value)} aria-label={`${p.name} cost`} /></td>
                <td className="num">{q && !Number.isNaN(c) ? rs(q * c) : "—"}</td>
              </tr>
            );
          })}
        </tbody>
      </table>

      <div className="form-grid" style={{ marginTop: 16 }}>
        {branches.length > 0 && (
          <label className="field">
            <span>Kept at branch</span>
            <select className="input" name="branchId" defaultValue={branches.length === 1 ? branches[0].id : ""}>
              <option value="" disabled>Pick a branch</option>
              {branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
            </select>
          </label>
        )}
        <label className="field"><span>Reference (GRN / invoice no.)</span><input className="input" name="ref" placeholder="GRN-001" /></label>
        <label className="field"><span>Supplier / tailor</span><input className="input" name="supplier" placeholder="Tailor Nimal" /></label>
        <label className="field"><span>Note</span><input className="input" name="note" /></label>
        <div className="field full"><span>Photo of the delivery (optional)</span><PhotoInput /></div>
      </div>

      {(state?.error || bad) && <div className="alert" style={{ marginTop: 12 }}>{bad ? "Check the quantities and costs" : state?.error}</div>}
      <div className="form-foot" style={{ alignItems: "center" }}>
        <span style={{ marginRight: "auto", color: "var(--muted)" }}>{pieces ? `${pieces} pieces · ${rs(total)}` : "Enter quantities"}</span>
        <button className="btn" disabled={pending || !pieces || bad}>{pending ? "Saving…" : `Stock in & print ${pieces || ""} labels`}</button>
      </div>
    </form>
  );
}
