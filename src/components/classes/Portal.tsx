"use client";

import { useRef, useState } from "react";
import { addMonths, classState, monthName, nowLK, t12 } from "@/lib/classes/rules";
import { markAttendance, payFee, type Cls, type Student } from "@/lib/classes/client/store";
import { useClasses } from "@/lib/classes/client/useClasses";
import { useScanner } from "@/components/pos/useScanner";
import { FeeReceiptModal } from "./FeeReceipt";

const lkr = (c: number) => `Rs. ${(c / 100).toLocaleString("en-LK", { maximumFractionDigits: 2 })}`;
type Log = { at: string; student: string; text: string; err?: boolean };

export default function Portal({ canPay }: { canPay: boolean }) {
  const v = useClasses();
  const [sid, setSid] = useState<string | null>(null);
  const [code, setCode] = useState("");
  const [msg, setMsg] = useState<{ text: string; err?: boolean } | null>(null);
  const [log, setLog] = useState<Log[]>([]);
  const [autoMark, setAutoMark] = useState(true);
  const [payFor, setPayFor] = useState<{ cls: Cls; months: string[] } | null>(null);
  const [receipt, setReceipt] = useState<string | null>(null);
  const scanRef = useRef<HTMLInputElement>(null);
  const now = nowLK();
  const s = sid ? v.studentById.get(sid) : undefined;

  const addLog = (st: Student, text: string, err?: boolean) =>
    setLog((l) => [{ at: new Date().toLocaleTimeString("en-GB", { timeZone: "Asia/Colombo", hour: "2-digit", minute: "2-digit" }), student: st.name, text, err }, ...l].slice(0, 30));

  function scan(raw: string) {
    const c = raw.trim().toUpperCase();
    if (!c) return;
    const st = v.studentByCode.get(c);
    if (!st) return setMsg({ text: `${c} — no student with this card. Sync, or check the card.`, err: true });
    if (!st.active) return setMsg({ text: `${st.name} is marked as no longer attending`, err: true });
    if (v.branchId && st.branchId !== v.branchId) setMsg({ text: `${st.name} belongs to another branch`, err: true });
    setSid(st.id);
    setPayFor(null);
    const today = v.classesOf(st.id).filter((x) => x.dayOfWeek === now.dow);
    const running = today.filter((x) => classState(x, now) === "now");
    if (autoMark && running.length === 1) {
      const cl = running[0];
      if (v.attended(st.id, cl.id, now.date)) {
        setMsg({ text: `${st.name} — already marked for ${cl.name}` });
      } else {
        markAttendance(st.id, cl.id);
        setMsg({ text: `✓ ${st.name} — attendance marked for ${cl.name}` });
        addLog(st, `Attended ${cl.name}`);
      }
    } else {
      setMsg({ text: today.length ? `${st.name} — pick the class below` : `${st.name} — no class today` });
    }
  }
  useScanner(scan);

  function mark(cl: Cls) {
    if (!s) return;
    if (markAttendance(s.id, cl.id)) {
      setMsg({ text: `✓ Attendance marked for ${cl.name}` });
      addLog(s, `Attended ${cl.name}`);
    }
  }

  /** Unpaid months: this month back to the month they joined the class (at most 3 back). */
  const dueMonths = (st: Student, cl: Cls) => {
    const from = (v.joined(st.id, cl.id) ?? now.date).slice(0, 7);
    return [-3, -2, -1, 0].map((n) => addMonths(now.month, n)).filter((m) => m >= from && !v.paid(st.id, cl.id, m));
  };

  const mine = s ? v.classesOf(s.id) : [];
  const today = mine.filter((x) => x.dayOfWeek === now.dow);

  return (
    <>
      <div className="pos-grid">
        <div style={{ display: "grid", gap: 16 }}>
          <div className="panel glass">
            <h2>Scan a class card</h2>
            <form className="scan" onSubmit={(e) => { e.preventDefault(); scan(code); setCode(""); }}>
              <input ref={scanRef} className="input" value={code} onChange={(e) => setCode(e.target.value)} placeholder="STU-00001" autoFocus aria-label="Student code" />
              <button className="btn">Find</button>
            </form>
            <div className={`scan-msg ${msg?.err ? "err" : "ok"}`} role="status" style={{ fontSize: 15 }}>{msg?.text}</div>
            <label className="check" style={{ marginTop: 6, width: "fit-content" }}>
              <input type="checkbox" checked={autoMark} onChange={(e) => setAutoMark(e.target.checked)} /> Mark attendance straight away when one class is on now
            </label>
          </div>

          {s ? (
            <div className="panel glass">
              <div style={{ display: "flex", gap: 12, alignItems: "center", marginBottom: 12 }}>
                <span className="avatar" style={{ width: 52, height: 52, fontSize: 20 }}>{s.name.split(" ").map((x) => x[0]).slice(0, 2).join("")}</span>
                <div style={{ flex: 1 }}>
                  <h2 style={{ margin: 0, fontSize: 22 }}>{s.name}</h2>
                  <div className="meta">{s.code}{s.grade ? ` · ${s.grade}` : ""}{s.parentPhone ? ` · Parent ${s.parentPhone}` : " · no parent mobile"}</div>
                </div>
              </div>
              <h3 style={{ fontSize: 15, margin: "0 0 6px" }}>Today</h3>
              {today.length === 0 ? (
                <p className="meta">No class for {s.name.split(" ")[0]} today.</p>
              ) : (
                today.map((cl) => {
                  const a = v.attended(s.id, cl.id, now.date);
                  const st = classState(cl, now);
                  return (
                    <div key={cl.id} className="lrow">
                      <span><b>{cl.name}</b><br /><span className="meta">{t12(cl.startTime)} – {t12(cl.endTime)}{cl.room ? ` · ${cl.room}` : ""}{st === "now" ? " · on now" : st === "later" ? " · later today" : " · finished"}</span></span>
                      {a ? <span className="badge ok">Attended {t12(nowLK(new Date(a.at)).time)}{a.pending ? " · not synced" : ""}</span> : <button type="button" className={`btn ${st === "now" ? "" : "ghost"} sm`} onClick={() => mark(cl)}>Mark attendance</button>}
                    </div>
                  );
                })
              )}
              <h3 style={{ fontSize: 15, margin: "18px 0 6px" }}>{monthName(now.month)} fees</h3>
              {mine.length === 0 && <p className="meta">Not enrolled in any class.</p>}
              {mine.map((cl) => {
                const p = v.paid(s.id, cl.id, now.month);
                const due = dueMonths(s, cl);
                return (
                  <div key={cl.id} className="lrow">
                    <span><b>{cl.name}</b><br /><span className="meta">{lkr(cl.feeCents)} / month{due.filter((m) => m !== now.month).length ? ` · also due: ${due.filter((m) => m !== now.month).map((m) => monthName(m).split(" ")[0]).join(", ")}` : ""}</span></span>
                    <span style={{ display: "flex", gap: 6, alignItems: "center" }}>
                      {p ? (
                        <>
                          <span className="badge ok">Paid</span>
                          <button type="button" className="btn ghost sm" onClick={() => setReceipt(p.id)}>Receipt</button>
                        </>
                      ) : (
                        <span className="badge late">Due</span>
                      )}
                      {canPay && due.length > 0 && <button type="button" className="btn sm" onClick={() => setPayFor({ cls: cl, months: due })}>Take fee</button>}
                    </span>
                  </div>
                );
              })}
              {payFor && <PayBox key={payFor.cls.id} s={s} cls={payFor.cls} months={payFor.months} onCancel={() => setPayFor(null)} onPaid={(id, m) => { setPayFor(null); setReceipt(id); addLog(s, `Paid ${monthName(m)} — ${payFor.cls.name}`); }} />}
            </div>
          ) : (
            <div className="panel glass"><p className="meta" style={{ margin: 0 }}>Scan a student&apos;s class card to mark attendance and take fees.</p></div>
          )}
        </div>

        <div className="panel glass">
          <h2>This session</h2>
          {log.length === 0 ? <p className="meta" style={{ margin: 0 }}>Scans show here.</p> : (
            <table className="tbl"><tbody>
              {log.map((l, i) => <tr key={i}><td className="meta" style={{ width: 54 }}>{l.at}</td><td><b>{l.student}</b><div className="meta">{l.text}</div></td></tr>)}
            </tbody></table>
          )}
        </div>
      </div>
      {receipt && <FeeReceiptModal v={v} payId={receipt} onClose={() => { setReceipt(null); scanRef.current?.focus(); }} />}
    </>
  );
}

function PayBox({ s, cls, months, onCancel, onPaid }: { s: Student; cls: Cls; months: string[]; onCancel: () => void; onPaid: (id: string, month: string) => void }) {
  const [month, setMonth] = useState(months.includes(nowLK().month) ? nowLK().month : months[0]);
  const [amount, setAmount] = useState(String(cls.feeCents / 100));
  const [method, setMethod] = useState<"cash" | "bank" | "card" | "online">("cash");
  const [err, setErr] = useState("");
  function pay() {
    const c = Math.round((Number(amount.replace(/[,\s]/g, "")) || 0) * 100);
    if (c <= 0) return setErr("Enter the amount");
    const p = payFee(s.id, cls.id, month, c, method);
    onPaid(p.id, month);
  }
  return (
    <div className="cust-card" style={{ marginTop: 12, padding: 14 }}>
      <strong>Take fee — {cls.name}</strong>
      <div className="form-grid" style={{ marginTop: 8 }}>
        <label className="field"><span>Month</span>
          <select className="input" value={month} onChange={(e) => setMonth(e.target.value)}>
            {months.map((m) => <option key={m} value={m}>{monthName(m)}</option>)}
          </select>
        </label>
        <label className="field"><span>Amount (Rs.)</span><input className="input" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} /></label>
        <label className="field"><span>Paid by</span>
          <select className="input" value={method} onChange={(e) => setMethod(e.target.value as typeof method)}>
            <option value="cash">Cash</option><option value="bank">Bank transfer</option><option value="card">Card</option><option value="online">Online</option>
          </select>
        </label>
      </div>
      {err && <div className="alert" style={{ marginTop: 8 }}>{err}</div>}
      <div className="quick">
        <button type="button" className="btn" onClick={pay}>Save & print receipt</button>
        <button type="button" className="btn ghost" onClick={onCancel}>Cancel</button>
      </div>
    </div>
  );
}
