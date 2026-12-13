"use client";

import { useEffect } from "react";
import { qrSvg } from "@/lib/qr";
import { monthName } from "@/lib/classes/rules";
import type { View } from "@/lib/classes/client/store";
import { printReceipt } from "@/components/pos/Receipt";

const lkr = (c: number) => `Rs. ${(c / 100).toLocaleString("en-LK", { maximumFractionDigits: 2 })}`;
const METHOD: Record<string, string> = { cash: "Cash", bank: "Bank transfer", card: "Card", online: "Online" };

/** 80 mm class fee receipt. */
export function FeeReceipt({ v, payId }: { v: View; payId: string }) {
  const p = v.payById.get(payId);
  if (!p) return null;
  const s = v.studentById.get(p.studentId);
  const c = v.classById.get(p.classId);
  const b = v.branches.find((x) => x.id === p.branchId);
  return (
    <div className="receipt">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/logo.png" alt="Dayan Kahandawala" className="r-logo" />
      <div className="r-center r-small">Dance Academy{b ? ` · ${b.name}` : ""}</div>
      <div className="r-title">CLASS FEE RECEIPT</div>
      <div className="r-center" dangerouslySetInnerHTML={{ __html: qrSvg(p.receiptNo, 100) }} />
      <div className="r-center r-code">{p.receiptNo}</div>
      <div className="r-row"><span>Date</span><span>{new Date(p.paidAt).toLocaleString("en-GB", { timeZone: "Asia/Colombo", day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" })}</span></div>
      <div className="r-row"><span>Student</span><span>{s?.name}</span></div>
      <div className="r-row"><span>Code</span><span>{s?.code}</span></div>
      <hr />
      <div className="r-row"><span>Class</span><span>{c?.name}</span></div>
      <div className="r-row"><span>Month</span><span>{monthName(p.month)}</span></div>
      <div className="r-row"><span>Paid by</span><span>{METHOD[p.method]}</span></div>
      <div className="r-row r-total"><span>PAID</span><span>{lkr(p.amountCents)}</span></div>
      <div className="r-center r-small" style={{ marginTop: 8 }}>Thank you!</div>
    </div>
  );
}

export function FeeReceiptModal({ v, payId, onClose }: { v: View; payId: string; onClose: () => void }) {
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [onClose]);
  const p = v.payById.get(payId);
  if (!p) return null;
  return (
    <div className="sheet receipt-sheet" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="sheet-box glass" role="dialog" aria-label="Receipt" style={{ width: "min(420px, 100%)" }}>
        <div className="no-print" style={{ display: "flex", gap: 8, marginBottom: 12, alignItems: "center" }}>
          <strong style={{ flex: 1 }}>Receipt {p.receiptNo}{p.pending ? " · saved on this device" : ""}</strong>
          <button className="btn" onClick={() => printReceipt()}>Print</button>
          <button className="btn ghost" onClick={onClose}>Done</button>
        </div>
        <div className="receipt-wrap"><FeeReceipt v={v} payId={payId} /></div>
      </div>
    </div>
  );
}
