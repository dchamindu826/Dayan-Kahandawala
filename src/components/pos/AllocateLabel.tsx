"use client";

import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { usePos } from "@/lib/pos/client/usePos";
import { sync } from "@/lib/pos/client/store";
import { allocateLabel } from "@/app/pos/stock/blank-labels/actions";

/**
 * Pop-up for a scanned blank label that is not on any piece yet:
 * pick the piece type (and branch) and the label goes on a new piece in stock.
 */
export default function AllocateLabel({ code, onClose, onDone }: { code: string; onClose: () => void; onDone?: (code: string) => void }) {
  const v = usePos();
  const groups = useMemo(() => {
    const out: { label: string; parts: { id: string; name: string; valueCents: number }[] }[] = [];
    for (const s of v.sets) {
      const parts = v.parts.filter((p) => p.setId === s.id);
      if (!parts.length) continue;
      const c = v.catById.get(s.categoryId);
      out.push({ label: `${c?.name ?? ""} · ${s.name}`, parts });
    }
    const pool = v.parts.filter((p) => !p.setId);
    if (pool.length) out.push({ label: "Jewellery pool", parts: pool });
    return out.sort((a, b) => a.label.localeCompare(b.label));
  }, [v.sets, v.parts, v.catById]);
  const branches = v.branches.filter((b) => b.hasPos !== false);
  const [partId, setPartId] = useState("");
  const [branchId, setBranchId] = useState(v.branchId ?? (branches.length === 1 ? branches[0].id : ""));
  const [cost, setCost] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!partId) return setErr("Pick the piece type");
    setBusy(true);
    setErr("");
    try {
      const r = await allocateLabel({ code, partId, branchId: branchId || null, cost });
      if (r?.error) return setErr(r.error);
      await sync();
      onDone?.(code);
      onClose();
    } catch {
      setErr("Could not save. This needs the internet; check it and try again.");
    } finally {
      setBusy(false);
    }
  }

  return createPortal(
    <div className="sheet" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="sheet-box glass" role="dialog" aria-modal aria-label={`Put ${code} on a piece`}>
        <h2>Put {code} on a piece</h2>
        <p className="meta" style={{ marginTop: 0 }}>This label is not on any piece yet. Pick what it is stuck on and it goes into stock now.</p>
        {!v.online && <div className="alert warn">You are offline. Connect to the internet to put a label on a piece.</div>}
        <form onSubmit={save} noValidate>
          <div className="form-grid">
            <label className="field full"><span>Piece type</span>
              <select className="input" value={partId} onChange={(e) => setPartId(e.target.value)} autoFocus>
                <option value="" disabled>Pick the costume piece or jewellery</option>
                {groups.map((g) => (
                  <optgroup key={g.label} label={g.label}>
                    {g.parts.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                  </optgroup>
                ))}
              </select>
            </label>
            {branches.length > 1 && (
              <label className="field"><span>Kept at branch</span>
                <select className="input" value={branchId} onChange={(e) => setBranchId(e.target.value)}>
                  <option value="" disabled>Pick the branch</option>
                  {branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
                </select>
              </label>
            )}
            <label className="field"><span>Cost (Rs., optional)</span><input className="input" inputMode="decimal" value={cost} onChange={(e) => setCost(e.target.value)} /></label>
          </div>
          {groups.length === 0 && <p className="meta">No piece types yet. Add them in the Stock hub first.</p>}
          {err && <div className="alert" style={{ marginTop: 12 }}>{err}</div>}
          <div className="form-foot">
            <button type="button" className="btn ghost" onClick={onClose}>Not now</button>
            <button className="btn" disabled={busy || !v.online}>{busy ? "Saving…" : "Put on piece"}</button>
          </div>
        </form>
      </div>
    </div>,
    document.body,
  );
}
