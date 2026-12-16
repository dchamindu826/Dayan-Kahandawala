"use client";

import { useActionState, useEffect } from "react";
import { keepValues } from "@/lib/keep-form";
import Sheet from "@/components/Sheet";
import { moveProductStock, saveProduct, type ProductResult } from "./actions";

type P = { id: string; code: string; name: string; priceCents: number; costCents: number; stockQty: number; lowAt: number; active: boolean; note: string | null };

function useDone(state: ProductResult, close: () => void) {
  useEffect(() => {
    if (state?.ok) close();
  }, [state, close]);
}
const Err = ({ state }: { state: ProductResult }) => (state?.error ? <div className="alert" style={{ marginTop: 12 }}>{state.error}</div> : null);
const rs = (c?: number) => (c ? String(c / 100) : "");

function ProductForm({ p, close }: { p?: P; close: () => void }) {
  const [state, action, pending] = useActionState<ProductResult, FormData>(saveProduct, undefined);
  useDone(state, close);
  return (
    <form onSubmit={keepValues(action)} noValidate>
      <input type="hidden" name="id" value={p?.id ?? ""} />
      <div className="form-grid">
        <label className="field full"><span>Name</span><input className="input" name="name" defaultValue={p?.name} placeholder="e.g. Ankle bells (pair)" autoFocus /></label>
        <label className="field"><span>Code / barcode (optional)</span><input className="input" name="code" defaultValue={p?.code} placeholder="Made for you if empty" style={{ textTransform: "uppercase" }} /></label>
        <label className="field"><span>Selling price (Rs.)</span><input className="input" name="price" inputMode="decimal" defaultValue={rs(p?.priceCents)} /></label>
        <label className="field"><span>Cost (Rs., optional)</span><input className="input" name="cost" inputMode="decimal" defaultValue={rs(p?.costCents)} /></label>
        <label className="field"><span>Warn when stock is at or below</span><input className="input" name="lowAt" type="number" min={0} defaultValue={p?.lowAt ?? 2} /></label>
        {!p && <label className="field"><span>How many in stock now</span><input className="input" name="openingQty" type="number" min={0} defaultValue={0} /></label>}
        {p && (
          <label className="field"><span>Status</span>
            <select className="input" name="active" defaultValue={p.active ? "on" : "off"}><option value="on">On sale</option><option value="off">Hidden from the counter</option></select>
          </label>
        )}
        <label className="field full"><span>Note (optional)</span><input className="input" name="note" defaultValue={p?.note ?? ""} /></label>
      </div>
      <Err state={state} />
      <div className="form-foot">
        <button type="button" className="btn ghost" onClick={close}>Cancel</button>
        <button className="btn" disabled={pending}>{pending ? "Saving…" : p ? "Save" : "Add product"}</button>
      </div>
    </form>
  );
}

export function ProductSheet({ p }: { p?: P }) {
  return (
    <Sheet trigger={p ? "Edit" : "+ Add product"} title={p ? `Edit ${p.name}` : "New sale product"} className={p ? "btn ghost sm" : "btn"}>
      {(close) => <ProductForm p={p} close={close} />}
    </Sheet>
  );
}

function StockForm({ p, close }: { p: P; close: () => void }) {
  const [state, action, pending] = useActionState<ProductResult, FormData>(moveProductStock, undefined);
  useDone(state, close);
  return (
    <form onSubmit={keepValues(action)} noValidate>
      <input type="hidden" name="id" value={p.id} />
      <p className="meta" style={{ marginTop: 0 }}>Now {p.stockQty} in stock.</p>
      <div className="checks" style={{ display: "grid", gap: 8 }}>
        <label className="check"><input type="radio" name="type" value="stock_in" defaultChecked /> Stock in — more arrived</label>
        <label className="check"><input type="radio" name="type" value="adjust" /> Correct the count (use − to take off)</label>
      </div>
      <div className="form-grid" style={{ marginTop: 12 }}>
        <label className="field"><span>How many</span><input className="input" name="qty" type="number" defaultValue={1} /></label>
        <label className="field"><span>Note</span><input className="input" name="note" placeholder="Supplier, or why the count changed" /></label>
      </div>
      <Err state={state} />
      <div className="form-foot">
        <button type="button" className="btn ghost" onClick={close}>Cancel</button>
        <button className="btn" disabled={pending}>{pending ? "Saving…" : "Save"}</button>
      </div>
    </form>
  );
}

export function ProductStockSheet({ p }: { p: P }) {
  return (
    <Sheet trigger="Stock" title={`Stock · ${p.name}`} className="btn ghost sm">
      {(close) => <StockForm p={p} close={close} />}
    </Sheet>
  );
}
