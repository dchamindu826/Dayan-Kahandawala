"use client";

import { useEffect, useState } from "react";
import { qrSvg } from "@/lib/qr";
import { describe, fmtDay, fmtTime, lkr, maskNic } from "@/lib/pos/client/derive";
import type { Rental, Sale, View } from "@/lib/pos/client/store";

/** 80 mm thermal bill. The QR holds the bill code, scanned at Punch in. */
export function Receipt({ v, r, kind = "issue" }: { v: View; r: Rental; kind?: "issue" | "settle" }) {
  const c = v.customerById.get(r.customerId);
  const branch = v.branches.find((b) => b.id === r.branchId);
  const s = r.settlement;
  return (
    <div className="receipt">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/logo.png" alt="Dayan Kahandawala" className="r-logo" />
      <div className="r-center r-small">Dance Costume Renting Studio{branch ? ` · ${branch.name}` : ""}</div>
      <div className="r-title">{kind === "issue" ? "RENTAL BILL" : "DEPOSIT SETTLEMENT"}</div>
      <div className="r-center" dangerouslySetInnerHTML={{ __html: qrSvg(r.billCode, 120) }} />
      <div className="r-center r-code">{r.billCode}</div>
      <div className="r-row"><span>Date</span><span>{fmtTime(kind === "issue" ? r.issuedAt : (r.settledAt ?? new Date().toISOString()))}</span></div>
      <div className="r-row"><span>Customer</span><span>{c?.name}</span></div>
      <div className="r-row"><span>NIC</span><span>{c ? maskNic(c.nic) : ""}</span></div>
      {c?.phone && <div className="r-row"><span>Phone</span><span>{c.phone}</span></div>}
      {r.event && <div className="r-row"><span>Event</span><span>{r.event}</span></div>}
      <hr />
      {r.items.map((l) => {
        const it = v.itemById.get(l.itemId);
        const d = describe(v, it);
        const tag = l.missing ? " MISSING" : kind === "settle" && l.damageCents ? ` dmg ${lkr(l.damageCents)}` : "";
        return (
          <div key={l.itemId} className="r-item">
            <span>{it?.code}</span>
            <span>{d.name}{tag}</span>
          </div>
        );
      })}
      <div className="r-row r-small"><span>{r.items.length} pieces</span><span /></div>
      <hr />
      {kind === "issue" ? (
        <>
          <div className="r-row"><span>Out</span><span>{fmtDay(r.outDate)}</span></div>
          <div className="r-row"><b>Return by</b><b>{fmtDay(r.dueDate)}</b></div>
          <hr />
          <div className="r-row"><span>Rent ({r.days} day{r.days > 1 ? "s" : ""})</span><span>{lkr(r.rentCents)}</span></div>
          {r.discounts.map((d) => <div key={d.id} className="r-row"><span>− {d.name}</span><span>{lkr(-d.amountCents)}</span></div>)}
          <div className="r-row"><span>Rent payable</span><span>{lkr(r.netRentCents)}</span></div>
          <div className="r-row"><span>Deposit (refundable)</span><span>{lkr(r.depositCents)}</span></div>
          <div className="r-row r-total"><span>PAID</span><span>{lkr(r.netRentCents + r.depositCents)}</span></div>
          <div className="r-note">Keep this bill. Bring it back with the costume. The deposit is refunded on return, less any damage or missing pieces.</div>
        </>
      ) : s ? (
        <>
          <div className="r-row"><span>Deposit</span><span>{lkr(s.depositCents)}</span></div>
          <div className="r-row"><span>Damages</span><span>{lkr(-s.damageCents)}</span></div>
          {s.missingCents > 0 && <div className="r-row"><span>Missing pieces</span><span>{lkr(-s.missingCents)}</span></div>}
          <div className="r-row r-total"><span>{s.refundCents >= 0 ? "REFUNDED" : "COLLECTED"}</span><span>{lkr(Math.abs(s.refundCents))}</span></div>
        </>
      ) : null}
      <div className="r-center r-small" style={{ marginTop: 8 }}>Thank you!</div>
    </div>
  );
}

/** Prints only the bill, on an 80 mm page. */
export function printReceipt() {
  const style = document.createElement("style");
  style.textContent = "@page { size: 80mm auto; margin: 2mm; }";
  document.head.appendChild(style);
  document.body.classList.add("print-receipt");
  const done = () => {
    document.body.classList.remove("print-receipt");
    style.remove();
    window.removeEventListener("afterprint", done);
  };
  window.addEventListener("afterprint", done);
  window.print();
  setTimeout(done, 1000);
}

/** Pop-up with the bill and a Print button (prints only the bill). */
export function ReceiptModal({ v, rentalId, kind, onClose }: { v: View; rentalId: string; kind: "issue" | "settle"; onClose: () => void }) {
  const r = v.rentalById.get(rentalId);
  const [printed, setPrinted] = useState(false);
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [onClose]);
  if (!r) return null;
  return (
    <div className="sheet receipt-sheet" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="sheet-box glass" role="dialog" aria-label="Bill" style={{ width: "min(420px, 100%)" }}>
        <div className="no-print" style={{ display: "flex", gap: 8, marginBottom: 12, alignItems: "center" }}>
          <strong style={{ flex: 1 }}>{kind === "issue" ? "Bill" : "Settlement"} {r.billCode}{r.pending ? " · saved on this device" : ""}</strong>
          <button className="btn" onClick={() => { printReceipt(); setPrinted(true); }}>{printed ? "Print again" : "Print"}</button>
          <button className="btn ghost" onClick={onClose}>Done</button>
        </div>
        <div className="receipt-wrap"><Receipt v={v} r={r} kind={kind} /></div>
      </div>
    </div>
  );
}

/** 80 mm sale receipt. */
export function SaleReceipt({ v, s }: { v: View; s: Sale }) {
  const branch = v.branches.find((b) => b.id === s.branchId);
  return (
    <div className="receipt">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/logo.png" alt="Dayan Kahandawala" className="r-logo" />
      <div className="r-center r-small">Dance Costume Renting Studio{branch ? ` · ${branch.name}` : ""}</div>
      <div className="r-title">{s.voidedAt ? "SALE — VOID" : "SALE RECEIPT"}</div>
      <div className="r-center r-code">{s.code}</div>
      <div className="r-row"><span>Date</span><span>{fmtTime(s.soldAt)}</span></div>
      {s.buyerName && <div className="r-row"><span>Buyer</span><span>{s.buyerName}</span></div>}
      {s.buyerPhone && <div className="r-row"><span>Phone</span><span>{s.buyerPhone}</span></div>}
      <hr />
      {s.lines.map((l, i) => (
        <div key={i}>
          <div className="r-item"><span>{l.description}</span><span /></div>
          <div className="r-row r-small"><span>{l.qty} × {lkr(l.unitCents)}</span><span>{lkr(l.qty * l.unitCents)}</span></div>
        </div>
      ))}
      <hr />
      <div className="r-row"><span>Subtotal</span><span>{lkr(s.subtotalCents)}</span></div>
      {s.discountCents > 0 && <div className="r-row"><span>Discount</span><span>{lkr(-s.discountCents)}</span></div>}
      <div className="r-row r-total"><span>PAID</span><span>{lkr(s.totalCents)}</span></div>
      <div className="r-row r-small"><span>Paid by</span><span>{({ cash: "Cash", bank: "Bank transfer", card: "Card", online: "Online" } as const)[s.method]}</span></div>
      {s.note && <div className="r-note">{s.note}</div>}
      <div className="r-center r-small" style={{ marginTop: 8 }}>Thank you!</div>
    </div>
  );
}

export function SaleReceiptModal({ v, saleId, onClose }: { v: View; saleId: string; onClose: () => void }) {
  const s = v.saleById.get(saleId);
  const [printed, setPrinted] = useState(false);
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [onClose]);
  if (!s) return null;
  return (
    <div className="sheet receipt-sheet" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="sheet-box glass" role="dialog" aria-label="Sale receipt" style={{ width: "min(420px, 100%)" }}>
        <div className="no-print" style={{ display: "flex", gap: 8, marginBottom: 12, alignItems: "center" }}>
          <strong style={{ flex: 1 }}>Sale {s.code}{s.pending ? " · saved on this device" : ""}</strong>
          <button className="btn" onClick={() => { printReceipt(); setPrinted(true); }}>{printed ? "Print again" : "Print"}</button>
          <button className="btn ghost" onClick={onClose}>Done</button>
        </div>
        {s.syncIssue && <div className="alert warn no-print" style={{ marginBottom: 10 }}>{s.syncIssue}</div>}
        <div className="receipt-wrap"><SaleReceipt v={v} s={s} /></div>
      </div>
    </div>
  );
}
