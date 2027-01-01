"use client";

import { useActionState, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { keepValues } from "@/lib/keep-form";
import { useScanner } from "@/components/pos/useScanner";
import { checkLabel, stockInScanned, type LabelResult } from "../blank-labels/actions";
import { PhotoInput } from "../StockForms";

type Part = { id: string; name: string; valueCents: number };
type Group = { id: string; label: string; parts: Part[] };
type Scan = { code: string; partId: string };
type Msg = { text: string; err?: boolean } | null;

const rs = (c: number) => `Rs. ${(c / 100).toLocaleString("en-LK", { maximumFractionDigits: 2 })}`;
const cents = (v: string) => {
  const n = Number(String(v).replace(/[,\s]/g, ""));
  return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) : NaN;
};

/** Stock in by scanning the blank labels already stuck on the pieces. */
export default function ScanInForm({ groups, branches, itemsHref, labelsHref }: { groups: Group[]; branches: { id: string; name: string }[]; itemsHref: string; labelsHref: string }) {
  const [gid, setGid] = useState(groups[0].id);
  const g = groups.find((x) => x.id === gid)!;
  const [partId, setPartId] = useState(g.parts[0]?.id ?? "");
  const [costs, setCosts] = useState<Record<string, string>>({});
  const [scans, setScans] = useState<Scan[]>([]);
  const [code, setCode] = useState("");
  const [msg, setMsg] = useState<Msg>(null);
  const [checking, setChecking] = useState(0);
  const [state, action, pending] = useActionState<LabelResult, FormData>(stockInScanned, undefined);
  const box = useRef<HTMLInputElement>(null);

  const allParts = useMemo(() => new Map(groups.flatMap((x) => x.parts.map((p) => [p.id, { ...p, group: x.label }] as const))), [groups]);
  const cost = (id: string) => costs[id] ?? String((allParts.get(id)?.valueCents ?? 0) / 100 || "");

  async function add(raw: string) {
    const c = raw.trim().toUpperCase();
    if (!c) return;
    if (!partId) return setMsg({ text: "Pick the piece type first", err: true });
    if (scans.some((s) => s.code === c)) return setMsg({ text: `${c} is already on this list`, err: true });
    setChecking((n) => n + 1);
    try {
      const r = await checkLabel(c);
      if (r.status === "free") {
        setScans((x) => [...x, { code: c, partId }]);
        setMsg({ text: `${c} → ${allParts.get(partId)?.name}` });
      } else if (r.status === "used") setMsg({ text: `${c} is already on a piece${r.piece ? ` (${r.piece})` : ""}. Use a new label.`, err: true });
      else if (r.status === "void") setMsg({ text: `${c} was replaced and can't be used again`, err: true });
      else setMsg({ text: `${c} is not one of our blank labels. Make labels in Blank QR labels first.`, err: true });
    } catch {
      setMsg({ text: "Could not check the label. Check the internet and scan again.", err: true });
    } finally {
      setChecking((n) => n - 1);
    }
  }
  useScanner((c) => add(c));

  const lines = useMemo(() => {
    const by = new Map<string, string[]>();
    scans.forEach((s) => by.set(s.partId, [...(by.get(s.partId) ?? []), s.code]));
    return [...by.entries()].map(([id, codes]) => ({ partId: id, costCents: cents(cost(id) || "0"), codes }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scans, costs]);
  const bad = lines.some((l) => Number.isNaN(l.costCents));
  const total = lines.reduce((a, l) => a + l.codes.length * (l.costCents || 0), 0);

  if (state?.ok) {
    return (
      <div className="card glass" role="status">
        <h2>{state.pieces} piece{state.pieces === 1 ? "" : "s"} in stock</h2>
        <p className="meta">Each piece now answers to the label stuck on it. They are ready to rent.</p>
        <div style={{ display: "flex", gap: 8, marginTop: 12 }}>
          <a className="btn" href="">Scan more</a>
          <Link className="btn ghost" href={itemsHref}>See all pieces</Link>
        </div>
      </div>
    );
  }

  return (
    <form onSubmit={keepValues(action)} className="card glass" noValidate>
      <input type="hidden" name="lines" value={JSON.stringify(lines)} />
      <div className="form-grid" style={{ gridTemplateColumns: "1.4fr 1fr 140px" }}>
        <label className="field">
          <span>Costume set or jewellery</span>
          <select className="input" value={gid} onChange={(e) => { const ng = groups.find((x) => x.id === e.target.value)!; setGid(ng.id); setPartId(ng.parts[0]?.id ?? ""); }}>
            {groups.map((x) => <option key={x.id} value={x.id}>{x.label}</option>)}
          </select>
        </label>
        <label className="field">
          <span>Piece type for the next scans</span>
          <select className="input" value={partId} onChange={(e) => setPartId(e.target.value)}>
            {g.parts.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        </label>
        <label className="field">
          <span>Cost each (Rs.)</span>
          <input className="input" inputMode="decimal" value={cost(partId)} onChange={(e) => setCosts((c) => ({ ...c, [partId]: e.target.value }))} />
        </label>
      </div>

      <div className="scan" style={{ marginTop: 14 }}>
        <input
          ref={box}
          className="input"
          value={code}
          onChange={(e) => setCode(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); add(code); setCode(""); } }}
          placeholder="Scan the label on the piece (DK-000123)"
          aria-label="Label code"
          autoFocus
        />
        <button type="button" className="btn" onClick={() => { add(code); setCode(""); box.current?.focus(); }}>Add</button>
      </div>
      <div className={`scan-msg ${msg?.err ? "err" : "ok"}`} role="status">{checking > 0 ? "Checking…" : msg?.text}</div>

      {scans.length > 0 && (
        <table className="tbl" style={{ marginTop: 10 }}>
          <thead><tr><th>Piece type</th><th>Labels scanned</th><th style={{ textAlign: "right" }}>Cost</th></tr></thead>
          <tbody>
            {lines.map((l) => {
              const p = allParts.get(l.partId)!;
              return (
                <tr key={l.partId}>
                  <td><b>{p.name}</b><div className="meta">{p.group}</div></td>
                  <td>
                    <div style={{ display: "flex", flexWrap: "wrap", gap: 4 }}>
                      {l.codes.map((c) => (
                        <button key={c} type="button" className="chip" title="Remove" onClick={() => setScans((x) => x.filter((s) => s.code !== c))} aria-label={`Remove ${c}`}>{c} ×</button>
                      ))}
                    </div>
                  </td>
                  <td className="num">{l.codes.length} × {Number.isNaN(l.costCents) ? "?" : rs(l.costCents)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}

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

      {(state?.error || bad) && <div className="alert" style={{ marginTop: 12 }}>{bad ? "Check the costs" : state?.error}</div>}
      <div className="form-foot" style={{ alignItems: "center" }}>
        <span style={{ marginRight: "auto", color: "var(--muted)" }}>
          {scans.length ? `${scans.length} pieces · ${rs(total)}` : <>No labels yet? <Link href={labelsHref}>Make blank labels</Link></>}
        </span>
        <button className="btn" disabled={pending || !scans.length || bad || checking > 0}>{pending ? "Saving…" : `Stock in ${scans.length || ""} pieces`}</button>
      </div>
    </form>
  );
}
