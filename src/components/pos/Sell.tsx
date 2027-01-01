"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { makeSale, type Item, type SaleLine } from "@/lib/pos/client/store";
import { usePos } from "@/lib/pos/client/usePos";
import { describe, fmtTime, lkr, openRentalOfItem } from "@/lib/pos/client/derive";
import { normalizePhone } from "@/lib/phone";
import { todayLK } from "@/lib/pos/rules";
import { useScanner } from "./useScanner";
import AllocateLabel from "./AllocateLabel";
import { SaleReceiptModal } from "./Receipt";

type Msg = { text: string; err?: boolean } | null;
type CartLine = SaleLine & { key: string; price: string };

const toCents = (s: string) => Math.round((Number(String(s).replace(/[,\s]/g, "")) || 0) * 100);
const rs = (c: number) => (c ? String(c / 100) : "");

export default function Sell() {
  const v = usePos();
  const [cart, setCart] = useState<CartLine[]>([]);
  const [code, setCode] = useState("");
  const [msg, setMsg] = useState<Msg>(null);
  const [q, setQ] = useState("");
  const [custom, setCustom] = useState({ description: "", qty: "1", price: "" });
  const [buyer, setBuyer] = useState({ name: "", phone: "" });
  const [discount, setDiscount] = useState("");
  const [method, setMethod] = useState<"cash" | "bank" | "card" | "online">("cash");
  const [note, setNote] = useState("");
  const [err, setErr] = useState("");
  const [receipt, setReceipt] = useState<string | null>(null);
  const scanRef = useRef<HTMLInputElement>(null);

  const inBranch = (it: Item) => !v.branchId || !it.branchId || it.branchId === v.branchId;

  function addPiece(it: Item) {
    if (cart.some((l) => l.kind === "piece" && l.itemId === it.id)) return setMsg({ text: `${it.code} is already on this sale`, err: true });
    if (it.status === "rented") {
      const r = openRentalOfItem(v, it.id);
      return setMsg({ text: `${it.code} is on rent${r ? ` (bill ${r.billCode})` : ""}. Punch it in before selling.`, err: true });
    }
    if (it.status === "sold") return setMsg({ text: `${it.code} is already sold`, err: true });
    if (it.status === "lost" || it.status === "retired") return setMsg({ text: `${it.code} is marked ${it.status}. Change its status in Stock first.`, err: true });
    if (!inBranch(it)) return setMsg({ text: `${it.code} belongs to another branch`, err: true });
    const d = describe(v, it);
    setCart((x) => [...x, { key: it.id, kind: "piece", itemId: it.id, description: `${it.code} · ${d.name}`, qty: 1, unitCents: d.valueCents, price: rs(d.valueCents) }]);
    setMsg({ text: `Added ${it.code} · ${d.name}${it.status === "damaged" ? " (marked for repair)" : ""}` });
  }

  function addProduct(id: string) {
    const p = v.productById.get(id);
    if (!p) return;
    const inCart = cart.find((l) => l.kind === "product" && l.productId === id);
    if (inCart) {
      setCart((x) => x.map((l) => (l.key === inCart.key ? ({ ...l, qty: l.qty + 1 } as CartLine) : l)));
    } else {
      setCart((x) => [...x, { key: `p:${id}`, kind: "product", productId: id, description: p.name, qty: 1, unitCents: p.priceCents, price: rs(p.priceCents) }]);
    }
    const left = p.stockQty - ((inCart?.qty ?? 0) + 1);
    setMsg({ text: `Added ${p.name}${left < 0 ? " — more than the stock count" : ""}`, err: left < 0 });
  }

  function add(raw: string) {
    const c = raw.trim().toUpperCase();
    if (!c) return;
    if (c.startsWith("B-")) return setMsg({ text: `${c} is a rental bill. Use Punch in to return it.`, err: true });
    const it = v.itemByCode.get(c);
    if (it) return addPiece(it);
    const p = v.productByCode.get(c);
    if (p) return addProduct(p.id);
    if (/^DK-\d+$/.test(c)) {
      setMsg({ text: `${c} — this label is not on a piece yet`, err: true });
      return setAllocate(c);
    }
    setMsg({ text: `${c} — not a piece or a product`, err: true });
  }
  useScanner((c) => add(c));
  // A blank label put on a piece from the pop-up goes on this bill once the piece has synced in
  const [allocate, setAllocate] = useState<string | null>(null);
  const [justAllocated, setJustAllocated] = useState<string | null>(null);
  useEffect(() => {
    if (justAllocated && v.itemByCode.has(justAllocated)) {
      setJustAllocated(null);
      add(justAllocated);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [justAllocated, v.itemByCode]);
  const allocatePopup = allocate && <AllocateLabel key={allocate} code={allocate} onClose={() => setAllocate(null)} onDone={(c) => setJustAllocated(c)} />;

  function addCustom() {
    const description = custom.description.trim();
    const qty = Math.floor(Number(custom.qty));
    if (description.length < 2) return setMsg({ text: "Describe the item first", err: true });
    if (!(qty >= 1)) return setMsg({ text: "Quantity must be 1 or more", err: true });
    if (!custom.price.trim() || Number.isNaN(Number(custom.price.replace(/[,\s]/g, "")))) return setMsg({ text: "Enter the price", err: true });
    setCart((x) => [...x, { key: crypto.randomUUID(), kind: "custom", description, qty, unitCents: toCents(custom.price), price: custom.price }]);
    setCustom({ description: "", qty: "1", price: "" });
    setMsg({ text: `Added ${description}` });
  }

  const products = useMemo(() => {
    const s = q.trim().toLowerCase();
    return v.products.filter((p) => p.active && (!s || p.name.toLowerCase().includes(s) || p.code.toLowerCase().includes(s))).sort((a, b) => a.name.localeCompare(b.name));
  }, [v.products, q]);

  const lines = cart.map((l) => ({ ...l, unitCents: toCents(l.price) }));
  const subtotal = lines.reduce((a, l) => a + l.qty * l.unitCents, 0);
  const disc = Math.min(subtotal, toCents(discount));
  const total = subtotal - disc;

  const today = todayLK();
  const todaySales = v.sales.filter((s) => !s.voidedAt && todayLK(new Date(s.soldAt)) === today).sort((a, b) => b.soldAt.localeCompare(a.soldAt));

  function reset() {
    setCart([]); setBuyer({ name: "", phone: "" }); setDiscount(""); setMethod("cash"); setNote(""); setErr(""); setMsg(null);
  }

  function complete() {
    setErr("");
    if (!cart.length) return setErr("Add at least one item");
    if (lines.some((l) => l.unitCents <= 0)) return setErr("Every line needs a price more than zero");
    if (buyer.phone && !normalizePhone(buyer.phone)) return setErr("Enter a valid mobile number, or leave it empty");
    if (toCents(discount) > subtotal) return setErr("The discount is more than the total");
    if (v.branches.length > 1 && !v.branchId) return setErr("Pick this counter's branch at the top first");
    const s = makeSale({
      buyerName: buyer.name.trim() || null,
      buyerPhone: normalizePhone(buyer.phone) ?? null,
      lines: lines.map((l) => { const { key, price, ...rest } = l; void key; void price; return rest as SaleLine; }),
      discountCents: disc,
      method,
      note: note.trim() || null,
    });
    setReceipt(s.id);
    reset();
  }

  return (
    <>
      {allocatePopup}
      <div className="pos-grid">
        <div style={{ display: "grid", gap: 16 }}>
          <div className="panel glass">
            <h2>Scan or pick</h2>
            <form className="scan" onSubmit={(e) => { e.preventDefault(); add(code); setCode(""); }}>
              <input ref={scanRef} className="input" value={code} onChange={(e) => setCode(e.target.value)} placeholder="Scan a piece QR or a product code" autoFocus aria-label="Piece or product code" />
              <button className="btn">Add</button>
            </form>
            <div className={`scan-msg ${msg?.err ? "err" : "ok"}`} role="status">{msg?.text}</div>

            <div style={{ display: "flex", alignItems: "center", gap: 10, margin: "10px 0 8px" }}>
              <strong style={{ flex: 1 }}>Sale products</strong>
              <input className="input" style={{ maxWidth: 220, height: 36 }} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search products" aria-label="Search products" />
            </div>
            {products.length === 0 ? (
              <p className="meta" style={{ margin: 0 }}>{v.products.length ? "No product matches." : "No sale products yet. Add them in Stock manage hub → Sale products."}</p>
            ) : (
              <div className="prod-tiles">
                {products.slice(0, 60).map((p) => {
                  const low = p.stockQty <= p.lowAt;
                  return (
                    <button key={p.id} type="button" className={`prod-tile${p.stockQty <= 0 ? " out" : ""}`} onClick={() => addProduct(p.id)}>
                      <b>{p.name}</b>
                      <span>{lkr(p.priceCents)}</span>
                      <small className={low ? "low" : ""}>{p.stockQty <= 0 ? "Out of stock" : `${p.stockQty} in stock`}</small>
                    </button>
                  );
                })}
              </div>
            )}

            <div style={{ marginTop: 14 }}>
              <strong>Something else</strong>
              <div className="form-grid" style={{ gridTemplateColumns: "1fr 80px 120px auto", marginTop: 6 }}>
                <input className="input" value={custom.description} onChange={(e) => setCustom({ ...custom, description: e.target.value })} placeholder="e.g. Hand-made headpiece" aria-label="Custom item" />
                <input className="input" inputMode="numeric" value={custom.qty} onChange={(e) => setCustom({ ...custom, qty: e.target.value })} aria-label="Quantity" />
                <input className="input" inputMode="decimal" value={custom.price} onChange={(e) => setCustom({ ...custom, price: e.target.value })} placeholder="Price Rs." aria-label="Unit price" />
                <button type="button" className="btn ghost" onClick={addCustom}>Add</button>
              </div>
            </div>
          </div>

          <div className="panel glass">
            <h2>Sold today · {todaySales.length}</h2>
            {todaySales.length === 0 ? (
              <p className="meta" style={{ margin: 0 }}>No sales yet today.</p>
            ) : (
              <table className="tbl">
                <tbody>
                  {todaySales.slice(0, 30).map((s) => (
                    <tr key={s.id} style={{ cursor: "pointer" }} onClick={() => setReceipt(s.id)}>
                      <td><code>{s.code}</code>{s.pending && <div className="meta">On this device</div>}</td>
                      <td>{s.buyerName ?? "Walk-in"}<div className="meta">{s.lines.length} line{s.lines.length > 1 ? "s" : ""} · {fmtTime(s.soldAt)}</div></td>
                      <td style={{ textAlign: "right" }}><b>{lkr(s.totalCents)}</b>{s.syncIssue && <div className="badge late">Check</div>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>

        <div className="panel glass">
          <h2>This sale · {cart.length} line{cart.length === 1 ? "" : "s"}</h2>
          {cart.length === 0 ? (
            <p className="meta" style={{ margin: 0 }}>Scan a piece from the rent stock, tap a product, or add something else.</p>
          ) : (
            <div className="sale-lines">
              {cart.map((l) => (
                <div key={l.key} className="sale-line">
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <strong>{l.description}</strong>
                    <div className="meta">{l.kind === "piece" ? "From the rent stock — leaves stock for good" : l.kind === "product" ? "Sale product" : "Other item"}</div>
                  </div>
                  {l.kind !== "piece" ? (
                    <input className="input qty" inputMode="numeric" value={l.qty} onChange={(e) => setCart((x) => x.map((y) => (y.key === l.key ? ({ ...y, qty: Math.max(1, Math.floor(Number(e.target.value)) || 1) } as CartLine) : y)))} aria-label={`Quantity of ${l.description}`} />
                  ) : (
                    <span className="qty-fixed">1</span>
                  )}
                  <input className="input price" inputMode="decimal" value={l.price} onChange={(e) => setCart((x) => x.map((y) => (y.key === l.key ? { ...y, price: e.target.value } : y)))} aria-label={`Price of ${l.description}`} />
                  <button type="button" className="btn ghost sm" aria-label={`Remove ${l.description}`} onClick={() => setCart((x) => x.filter((y) => y.key !== l.key))}>×</button>
                </div>
              ))}
            </div>
          )}

          <div className="form-grid" style={{ marginTop: 12 }}>
            <label className="field"><span>Buyer name (optional)</span><input className="input" value={buyer.name} onChange={(e) => setBuyer({ ...buyer, name: e.target.value })} /></label>
            <label className="field"><span>Mobile (optional)</span><input className="input" type="tel" value={buyer.phone} onChange={(e) => setBuyer({ ...buyer, phone: e.target.value })} placeholder="07X XXX XXXX" /></label>
            <label className="field"><span>Discount (Rs.)</span><input className="input" inputMode="decimal" value={discount} onChange={(e) => setDiscount(e.target.value)} placeholder="0" /></label>
            <label className="field"><span>Paid by</span>
              <select className="input" value={method} onChange={(e) => setMethod(e.target.value as typeof method)}>
                <option value="cash">Cash</option><option value="bank">Bank transfer</option><option value="card">Card</option><option value="online">Online</option>
              </select>
            </label>
            <label className="field full"><span>Note (optional)</span><input className="input" value={note} onChange={(e) => setNote(e.target.value)} maxLength={200} /></label>
          </div>
          <div className="sum"><span>Subtotal</span><b>{lkr(subtotal)}</b></div>
          {disc > 0 && <div className="sum"><span>Discount</span><b>{lkr(-disc)}</b></div>}
          <div className="sum big"><span>Collect now</span><b>{lkr(total)}</b></div>
          {err && <div className="alert" role="alert" style={{ marginTop: 8 }}>{err}</div>}
          <button type="button" className="btn" style={{ width: "100%", height: 50, marginTop: 10, fontSize: 16 }} onClick={complete} disabled={!v.ready}>
            Complete sale & print
          </button>
          {!v.online && <p className="meta" style={{ marginTop: 8 }}>Offline: the sale is saved on this device and sent when the internet is back.</p>}
        </div>
      </div>
      {receipt && <SaleReceiptModal v={v} saleId={receipt} onClose={() => { setReceipt(null); scanRef.current?.focus(); }} />}
    </>
  );
}
