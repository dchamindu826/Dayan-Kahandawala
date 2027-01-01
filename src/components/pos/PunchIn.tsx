"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { settlementFor } from "@/lib/pos/rules";
import { returnItems, settleRental } from "@/lib/pos/client/store";
import { usePos } from "@/lib/pos/client/usePos";
import { describe, fmtDay, lkr, openRentalOfItem, stateOf } from "@/lib/pos/client/derive";
import { useScanner } from "./useScanner";
import { ReceiptModal } from "./Receipt";

type Back = { damage: string; note: string; repair: boolean };

export default function PunchIn({ initialBill }: { initialBill?: string }) {
  const v = usePos();
  const [rid, setRid] = useState<string | null>(null);
  const [back, setBack] = useState<Record<string, Back>>({});
  const [code, setCode] = useState("");
  const [msg, setMsg] = useState<{ text: string; err?: boolean } | null>(null);
  const [q, setQ] = useState("");
  const [confirmSettle, setConfirmSettle] = useState(false);
  const [receipt, setReceipt] = useState<string | null>(null);
  const scanRef = useRef<HTMLInputElement>(null);

  const r = rid ? v.rentalById.get(rid) : undefined;
  // Opened from a link like ?bill=B-XXXX (once the data has loaded)
  const opened = useRef(false);
  useEffect(() => {
    if (opened.current || !initialBill || !v.ready) return;
    const found = v.rentalByCode.get(initialBill.toUpperCase()) ?? v.rentalById.get(initialBill);
    if (found) {
      opened.current = true;
      setRid(found.id);
    }
  }, [initialBill, v]);

  function open(id: string) {
    setRid(id);
    setBack({});
    setConfirmSettle(false);
  }

  function scan(raw: string) {
    const c = raw.trim().toUpperCase();
    if (!c) return;
    if (c.startsWith("B-")) {
      const bill = v.rentalByCode.get(c);
      if (!bill) return setMsg({ text: `${c} — bill not found on this device yet. Sync, then try again.`, err: true });
      open(bill.id);
      return setMsg({ text: `Bill ${c} opened. Scan each piece that came back.` });
    }
    const it = v.itemByCode.get(c);
    if (!it) return setMsg({ text: /^DK-\d+$/.test(c) ? `${c} — this label is not on a piece yet. Stock it in first (Stock in → Scan stuck labels).` : `${c} — not in the stock list`, err: true });
    const bill = r?.items.some((l) => l.itemId === it.id && !l.returnedAt && !l.missing) ? r : openRentalOfItem(v, it.id);
    if (!bill) return setMsg({ text: `${c} is not out on any open bill`, err: true });
    if (!r || bill.id !== r.id) {
      setRid(bill.id);
      setBack({ [it.id]: { damage: "", note: "", repair: false } });
      setConfirmSettle(false);
      return setMsg({ text: `${c} is on bill ${bill.billCode} — marked as back` });
    }
    if (back[it.id]) return setMsg({ text: `${c} already marked as back`, err: true });
    setBack((b) => ({ ...b, [it.id]: { damage: "", note: "", repair: false } }));
    setMsg({ text: `${c} · ${describe(v, it).name} — back` });
  }
  useScanner(scan);

  const openBills = useMemo(() => {
    const s = q.trim().toLowerCase();
    return v.rentals
      .filter((x) => x.status !== "settled")
      .filter((x) => {
        if (!s) return true;
        const c = v.customerById.get(x.customerId);
        return [x.billCode, c?.name, c?.nic, c?.phone].some((t) => String(t ?? "").toLowerCase().includes(s));
      })
      .sort((a, b) => a.dueDate.localeCompare(b.dueDate));
  }, [v, q]);

  const cents = (s: string) => Math.round((Number(String(s).replace(/[,\s]/g, "")) || 0) * 100);
  const valueOf = (id: string) => describe(v, v.itemById.get(id)).valueCents;

  function saveReturn() {
    if (!r) return;
    const items = Object.entries(back).map(([itemId, b]) => ({ itemId, damageCents: cents(b.damage), damageNote: b.note.trim() || null, needsRepair: b.repair }));
    if (!items.length) return setMsg({ text: "Scan the pieces that came back first", err: true });
    if (items.some((i) => i.damageCents < 0)) return setMsg({ text: "Damage amounts can't be negative", err: true });
    const noNote = items.find((i) => i.damageCents > 0 && !i.damageNote);
    if (noNote) return setMsg({ text: `Write what is damaged on ${v.itemById.get(noNote.itemId)?.code ?? "the piece"} before you punch in`, err: true });
    returnItems(r.id, items);
    setBack({});
    setMsg({ text: `${items.length} piece${items.length > 1 ? "s" : ""} punched in` });
  }

  function settle() {
    if (!r) return;
    settleRental(r.id);
    setConfirmSettle(false);
    setReceipt(r.id);
  }

  const c = r ? v.customerById.get(r.customerId) : undefined;
  const st = r ? stateOf(r) : null;
  const preview = r ? settlementFor({ depositCents: r.depositCents, items: r.items, valueOf }) : null;
  const outLines = r ? r.items.filter((l) => !l.returnedAt && !l.missing) : [];

  return (
    <>
      <div className="pos-grid">
        <div style={{ display: "grid", gap: 16 }}>
          <div className="panel glass">
            <h2>Scan the bill QR or the pieces</h2>
            <form className="scan" onSubmit={(e) => { e.preventDefault(); scan(code); setCode(""); }}>
              <input ref={scanRef} className="input" value={code} onChange={(e) => setCode(e.target.value)} placeholder="B-XXXXXXXX or a piece code" autoFocus aria-label="Bill or piece code" />
              <button className="btn">Find</button>
            </form>
            <div className={`scan-msg ${msg?.err ? "err" : "ok"}`} role="status">{msg?.text}</div>
          </div>

          {r && c && st ? (
            <div className="panel glass">
              <div style={{ display: "flex", alignItems: "flex-start", gap: 10 }}>
                <div style={{ flex: 1 }}>
                  <h2 style={{ marginBottom: 4 }}>Bill {r.billCode} · {c.name}</h2>
                  <div className="meta">
                    {c.phone ?? "no phone"} · out {fmtDay(r.outDate)} · due {fmtDay(r.dueDate)} · deposit {lkr(r.depositCents)}
                    {r.pending && " · saved on this device"}
                  </div>
                </div>
                {r.status === "settled" ? <span className="badge ok">Settled</span> : st.late > 0 ? <span className="badge late">{st.late} day{st.late > 1 ? "s" : ""} late</span> : <span className="badge ok">On time</span>}
              </div>
              {r.syncIssue && <div className="alert warn" style={{ marginTop: 10 }}>{r.syncIssue}</div>}
              <table className="tbl" style={{ marginTop: 10 }}>
                <tbody>
                  {r.items.map((l) => {
                    const it = v.itemById.get(l.itemId);
                    const d = describe(v, it);
                    const b = back[l.itemId];
                    return (
                      <tr key={l.itemId}>
                        <td style={{ width: 150 }}>
                          <span className={`code-chip ${l.returnedAt ? (l.damageCents ? "dmg" : "back") : b ? "back" : l.missing ? "dmg" : "out"}`}>{it?.code}</span>
                        </td>
                        <td>
                          {d.name}
                          <div className="meta">
                            {l.returnedAt ? `Back${l.damageCents ? ` · damage ${lkr(l.damageCents)}${l.damageNote ? ` (${l.damageNote})` : ""}` : ""}` : l.missing ? `Missing — charged ${lkr(d.valueCents)}` : b ? "Back now" : "Still with the customer"}
                          </div>
                          {b && (() => {
                            const amount = cents(b.damage);
                            const set = (patch: Partial<Back>) => setBack((x) => ({ ...x, [l.itemId]: { ...b, ...patch } }));
                            return (
                              <div className="dmg-box">
                                <div className="dmg-presets" role="group" aria-label={`Damage charge for ${it?.code}`}>
                                  <button type="button" className={`pill${!amount ? " on" : ""}`} onClick={() => set({ damage: "", note: "" })}>No damage</button>
                                  {[250, 500, 1000].map((n) => (
                                    <button key={n} type="button" className={`pill${amount === n * 100 ? " on" : ""}`} onClick={() => set({ damage: String(n) })}>Rs. {n}</button>
                                  ))}
                                  {d.valueCents > 0 && <button type="button" className={`pill${amount === d.valueCents ? " on" : ""}`} onClick={() => set({ damage: String(d.valueCents / 100), repair: true })}>Full value {lkr(d.valueCents)}</button>}
                                </div>
                                <div className="form-grid" style={{ gridTemplateColumns: "150px 1fr auto" }}>
                                  <input className="input" style={{ height: 40, fontSize: 15 }} inputMode="decimal" placeholder="Other amount, Rs." value={b.damage} onChange={(e) => set({ damage: e.target.value })} aria-label={`Damage amount for ${it?.code}`} />
                                  <input className="input" style={{ height: 40, fontSize: 15 }} placeholder={amount ? "What is damaged? (needed)" : "Note (optional)"} value={b.note} onChange={(e) => set({ note: e.target.value })} aria-label={`Damage note for ${it?.code}`} />
                                  <label className="check" style={{ height: 40 }}><input type="checkbox" checked={b.repair} onChange={(e) => set({ repair: e.target.checked })} /> Needs repair</label>
                                </div>
                                {amount > 0 && d.valueCents > 0 && amount > d.valueCents && <div className="alert warn" style={{ padding: "6px 10px" }}>This is more than the piece is worth ({lkr(d.valueCents)}). Check the amount.</div>}
                              </div>
                            );
                          })()}
                        </td>
                        <td style={{ textAlign: "right", width: 80 }}>
                          {!l.returnedAt && !l.missing && r.status !== "settled" && (b ? (
                            <button type="button" className="btn ghost sm" onClick={() => setBack((x) => { const n = { ...x }; delete n[l.itemId]; return n; })}>Undo</button>
                          ) : (
                            <button type="button" className="btn ghost sm" onClick={() => setBack((x) => ({ ...x, [l.itemId]: { damage: "", note: "", repair: false } }))}>Back</button>
                          ))}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              {r.status !== "settled" && (
                <div className="quick">
                  {outLines.length > Object.keys(back).length && (
                    <button type="button" className="btn ghost" onClick={() => setBack(Object.fromEntries(outLines.map((l) => [l.itemId, back[l.itemId] ?? { damage: "", note: "", repair: false }])))}>
                      All {outLines.length} remaining are back
                    </button>
                  )}
                  {Object.keys(back).length > 0 && <button type="button" className="btn" onClick={saveReturn}>Punch in {Object.keys(back).length} piece{Object.keys(back).length > 1 ? "s" : ""}</button>}
                </div>
              )}
            </div>
          ) : (
            <div className="panel glass">
              <h2>Open bills · {openBills.length}</h2>
              <input className="input" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search name, NIC, phone or bill" style={{ marginBottom: 10 }} />
              {openBills.length === 0 ? (
                <p style={{ color: "var(--muted)", margin: 0 }}>No open bills.</p>
              ) : (
                <table className="tbl">
                  <tbody>
                    {openBills.slice(0, 50).map((x) => {
                      const cu = v.customerById.get(x.customerId);
                      const s = stateOf(x);
                      return (
                        <tr key={x.id} style={{ cursor: "pointer" }} onClick={() => open(x.id)}>
                          <td><code>{x.billCode}</code></td>
                          <td>{cu?.name}<div className="meta">{cu?.phone ?? ""}</div></td>
                          <td>{s.out ? `${s.out} out` : "All back"}</td>
                          <td>{s.late > 0 ? <span className="badge late">{s.late}d late</span> : <span className="badge ok">due {fmtDay(x.dueDate)}</span>}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              )}
            </div>
          )}
        </div>

        <div className="panel glass">
          <h2>Deposit settlement</h2>
          {!r || !preview ? (
            <p style={{ color: "var(--muted)", margin: 0 }}>Open a bill to settle its deposit.</p>
          ) : r.status === "settled" && r.settlement ? (
            <>
              <div className="sum"><span>Deposit</span><b>{lkr(r.settlement.depositCents)}</b></div>
              <div className="sum"><span>Damages</span><b>{lkr(-r.settlement.damageCents)}</b></div>
              {r.settlement.missingCents > 0 && <div className="sum"><span>Missing pieces</span><b>{lkr(-r.settlement.missingCents)}</b></div>}
              <div className="sum big"><span>{r.settlement.refundCents >= 0 ? "Refunded" : "Collected"}</span><b>{lkr(Math.abs(r.settlement.refundCents))}</b></div>
              <div className="quick">
                <button type="button" className="btn ghost" onClick={() => setReceipt(r.id)}>Print settlement</button>
                <button type="button" className="btn ghost" onClick={() => { setRid(null); scanRef.current?.focus(); }}>Next bill</button>
              </div>
            </>
          ) : (
            <>
              <div className="sum"><span>Back</span><b>{r.items.length - outLines.length} / {r.items.length}</b></div>
              <div className="sum"><span>Deposit</span><b>{lkr(preview.depositCents)}</b></div>
              <div className="sum"><span>Damages</span><b>{lkr(-preview.damageCents)}</b></div>
              {preview.missingCents > 0 && <div className="sum"><span>{outLines.length} not back (charged at full value)</span><b>{lkr(-preview.missingCents)}</b></div>}
              <div className="sum big"><span>{preview.refundCents >= 0 ? "Refund to customer" : "Collect from customer"}</span><b>{lkr(Math.abs(preview.refundCents))}</b></div>
              {Object.keys(back).length > 0 && <p className="meta">Punch in the scanned pieces first.</p>}
              {!confirmSettle ? (
                <button type="button" className="btn" style={{ width: "100%", marginTop: 10 }} disabled={Object.keys(back).length > 0} onClick={() => (outLines.length ? setConfirmSettle(true) : settle())}>
                  {outLines.length ? "Settle now (charge missing pieces)" : preview.refundCents >= 0 ? `Settle & refund ${lkr(preview.refundCents)}` : `Settle & collect ${lkr(-preview.refundCents)}`}
                </button>
              ) : (
                <div className="alert warn" style={{ marginTop: 10 }}>
                  {outLines.length} piece{outLines.length > 1 ? "s are" : " is"} still out. Settling marks {outLines.length > 1 ? "them" : "it"} as lost and charges {lkr(preview.missingCents)}. This can&apos;t be undone here.
                  <div className="quick">
                    <button type="button" className="btn danger" onClick={settle}>Yes, settle</button>
                    <button type="button" className="btn ghost" onClick={() => setConfirmSettle(false)}>Cancel</button>
                  </div>
                </div>
              )}
              <button type="button" className="btn ghost" style={{ width: "100%", marginTop: 8 }} onClick={() => { setRid(null); setBack({}); }}>Close bill</button>
            </>
          )}
        </div>
      </div>
      {receipt && <ReceiptModal v={v} rentalId={receipt} kind="settle" onClose={() => setReceipt(null)} />}
    </>
  );
}
