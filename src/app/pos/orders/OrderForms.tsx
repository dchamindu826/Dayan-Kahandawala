"use client";

import { useActionState, useEffect, useState } from "react";
import { keepValues } from "@/lib/keep-form";
import { useRouter } from "next/navigation";
import Sheet from "@/components/Sheet";
import { addOrderPayment, cancelOrder, createOrder, deliverOrder, returnOrder, setOrderStep, type OrderResult } from "./actions";

const Err = ({ state }: { state: OrderResult }) => (state?.error ? <div className="alert" role="alert" style={{ marginTop: 12 }}>{state.error}</div> : null);
const rs = (c: number) => (c > 0 ? String(c / 100) : "");
const fmt = (c: number) => `Rs. ${(c / 100).toLocaleString("en-LK", { maximumFractionDigits: 2 })}`;
const toCents = (s: string) => Math.round((Number(String(s).replace(/[,\s]/g, "")) || 0) * 100);

function useDone(state: OrderResult, close: () => void) {
  useEffect(() => {
    if (state?.ok) close();
  }, [state, close]);
}
const Methods = () => (
  <label className="field"><span>Paid by</span>
    <select className="input" name="method" defaultValue="cash"><option value="cash">Cash</option><option value="bank">Bank transfer</option><option value="card">Card</option><option value="online">Online</option></select>
  </label>
);
function Foot({ close, pending, label, danger }: { close: () => void; pending: boolean; label: string; danger?: boolean }) {
  return (
    <div className="form-foot">
      <button type="button" className="btn ghost" onClick={close}>Cancel</button>
      <button className={`btn${danger ? " danger" : ""}`} disabled={pending}>{pending ? "Saving…" : label}</button>
    </div>
  );
}

// ---------------------------------------------------------------- new order
function NewOrderForm({ close, branches, today, base }: { close: () => void; branches: { id: string; name: string }[]; today: string; base: string }) {
  const [state, action, pending] = useActionState<OrderResult, FormData>(createOrder, undefined);
  const [kind, setKind] = useState<"rent" | "sell">("sell");
  const [lines, setLines] = useState([{ k: 1, d: "", q: "1", p: "" }]);
  const router = useRouter();
  useEffect(() => {
    if (state?.ok && state.id) {
      close();
      router.push(`${base}/${state.id}`);
    }
  }, [state, close, router, base]);
  const total = lines.reduce((a, l) => a + (Number(l.q) || 0) * toCents(l.p), 0);
  return (
    <form onSubmit={keepValues(action)} noValidate>
      <div className="seg" style={{ width: "fit-content", marginBottom: 12 }}>
        <button type="button" className={kind === "sell" ? "on" : ""} onClick={() => setKind("sell")}>Make to sell</button>
        <button type="button" className={kind === "rent" ? "on" : ""} onClick={() => setKind("rent")}>Make to rent</button>
      </div>
      <input type="hidden" name="kind" value={kind} />
      <div className="form-grid">
        <label className="field"><span>Customer name</span><input className="input" name="buyerName" autoFocus /></label>
        <label className="field"><span>Mobile</span><input className="input" name="buyerPhone" type="tel" placeholder="07X XXX XXXX" /></label>
        <label className="field"><span>NIC {kind === "rent" ? "" : "(optional)"}</span><input className="input" name="buyerNic" style={{ textTransform: "uppercase" }} /></label>
        {branches.length > 1 && (
          <label className="field"><span>Branch</span>
            <select className="input" name="branchId">{branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select>
          </label>
        )}
      </div>

      <div style={{ marginTop: 12 }}>
        <strong>What to make</strong>
        {lines.map((l, i) => (
          <div key={l.k} className="form-grid" style={{ gridTemplateColumns: "1fr 70px 120px 36px", marginTop: 6 }}>
            <input className="input" name="lineDescription" value={l.d} onChange={(e) => setLines((x) => x.map((y) => (y.k === l.k ? { ...y, d: e.target.value } : y)))} placeholder="e.g. Kandyan ves set, size M, red" aria-label={`Item ${i + 1}`} />
            <input className="input" name="lineQty" inputMode="numeric" value={l.q} onChange={(e) => setLines((x) => x.map((y) => (y.k === l.k ? { ...y, q: e.target.value } : y)))} aria-label={`Quantity ${i + 1}`} />
            <input className="input" name="linePrice" inputMode="decimal" value={l.p} onChange={(e) => setLines((x) => x.map((y) => (y.k === l.k ? { ...y, p: e.target.value } : y)))} placeholder={kind === "rent" ? "Rent Rs." : "Price Rs."} aria-label={`Price ${i + 1}`} />
            <button type="button" className="btn ghost sm" aria-label="Remove item" disabled={lines.length === 1} onClick={() => setLines((x) => x.filter((y) => y.k !== l.k))}>×</button>
          </div>
        ))}
        <button type="button" className="btn ghost sm" style={{ marginTop: 6 }} onClick={() => setLines((x) => [...x, { k: Date.now(), d: "", q: "1", p: "" }])}>+ Another item</button>
      </div>

      <div className="form-grid" style={{ marginTop: 12 }}>
        <label className="field"><span>Ready by</span><input className="input" type="date" name="readyBy" min={today} /></label>
        <label className="field"><span>Event date (optional)</span><input className="input" type="date" name="eventDate" /></label>
        {kind === "rent" && <label className="field"><span>Must come back by</span><input className="input" type="date" name="returnBy" min={today} /></label>}
        {kind === "rent" && <label className="field"><span>Deposit to take on hand-over (Rs.)</span><input className="input" name="deposit" inputMode="decimal" placeholder="e.g. 10000" /></label>}
        <label className="field"><span>Advance paid now (Rs.)</span><input className="input" name="advance" inputMode="decimal" placeholder="0" /></label>
        <Methods />
        <label className="field full"><span>Note for the maker (sizes, colours)</span><textarea className="input" name="note" rows={2} maxLength={500} /></label>
      </div>
      <div className="sum big"><span>{kind === "rent" ? "Rent total" : "Order total"}</span><b>{fmt(total)}</b></div>
      <Err state={state} />
      <Foot close={close} pending={pending} label="Save order" />
    </form>
  );
}

export function NewOrder({ branches, today, base }: { branches: { id: string; name: string }[]; today: string; base: string }) {
  return (
    <Sheet trigger="+ New order" title="New made-to-order job" className="btn">
      {(close) => <NewOrderForm close={close} branches={branches} today={today} base={base} />}
    </Sheet>
  );
}

// ---------------------------------------------------------------- actions on one order
function StepForm({ id, to, label, makerNote, close }: { id: string; to: string; label: string; makerNote: string | null; close: () => void }) {
  const [state, action, pending] = useActionState<OrderResult, FormData>(setOrderStep, undefined);
  useDone(state, close);
  return (
    <form onSubmit={keepValues(action)} noValidate>
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="to" value={to} />
      <label className="field"><span>Workshop note (optional)</span><textarea className="input" name="makerNote" rows={2} defaultValue={makerNote ?? ""} maxLength={500} placeholder="e.g. Given to tailor Nimal on Monday" /></label>
      <Err state={state} />
      <Foot close={close} pending={pending} label={label} />
    </form>
  );
}
export function StepButton(p: { id: string; to: string; label: string; makerNote: string | null; primary?: boolean }) {
  return (
    <Sheet trigger={p.label} title={p.label} className={p.primary ? "btn" : "btn ghost"}>
      {(close) => <StepForm {...p} close={close} />}
    </Sheet>
  );
}

function PayForm({ id, due, close }: { id: string; due: number; close: () => void }) {
  const [state, action, pending] = useActionState<OrderResult, FormData>(addOrderPayment, undefined);
  useDone(state, close);
  return (
    <form onSubmit={keepValues(action)} noValidate>
      <input type="hidden" name="id" value={id} />
      <p className="meta" style={{ marginTop: 0 }}>{fmt(due)} still due.</p>
      <div className="form-grid">
        <label className="field"><span>Amount (Rs.)</span><input className="input" name="amount" inputMode="decimal" defaultValue={rs(due)} autoFocus /></label>
        <Methods />
        <label className="field full"><span>Note (optional)</span><input className="input" name="note" /></label>
      </div>
      <Err state={state} />
      <Foot close={close} pending={pending} label="Take payment" />
    </form>
  );
}
export function PayButton({ id, due }: { id: string; due: number }) {
  return (
    <Sheet trigger="Take a payment" title="Take a payment" className="btn ghost">
      {(close) => <PayForm id={id} due={due} close={close} />}
    </Sheet>
  );
}

function DeliverForm({ id, due, depositDue, rent, close }: { id: string; due: number; depositDue: number; rent: boolean; close: () => void }) {
  const [state, action, pending] = useActionState<OrderResult, FormData>(deliverOrder, undefined);
  const [bal, setBal] = useState(rs(due));
  const [dep, setDep] = useState(rs(depositDue));
  useDone(state, close);
  const owed = Math.max(0, due - toCents(bal));
  return (
    <form onSubmit={keepValues(action)} noValidate>
      <input type="hidden" name="id" value={id} />
      <div className="form-grid">
        <label className="field"><span>Balance now (Rs.) — {fmt(due)} due</span><input className="input" name="balance" inputMode="decimal" value={bal} onChange={(e) => setBal(e.target.value)} /></label>
        {rent && <label className="field"><span>Deposit (Rs.) — refunded on return</span><input className="input" name="deposit" inputMode="decimal" value={dep} onChange={(e) => setDep(e.target.value)} /></label>}
        <Methods />
      </div>
      {(owed > 0 || (rent && toCents(dep) < depositDue)) && (
        <label className="check" style={{ marginTop: 10 }}><input type="checkbox" name="allowOwed" value="yes" /> Let them pay the rest later{owed > 0 ? ` (${fmt(owed)} still due)` : ""}</label>
      )}
      <div className="sum big"><span>Collect now</span><b>{fmt(toCents(bal) + (rent ? toCents(dep) : 0))}</b></div>
      <Err state={state} />
      <Foot close={close} pending={pending} label="Hand over" />
    </form>
  );
}
export function DeliverButton(p: { id: string; due: number; depositDue: number; rent: boolean }) {
  return (
    <Sheet trigger="Hand over to customer" title="Hand over" className="btn">
      {(close) => <DeliverForm {...p} close={close} />}
    </Sheet>
  );
}

function ReturnForm({ id, held, close }: { id: string; held: number; close: () => void }) {
  const [state, action, pending] = useActionState<OrderResult, FormData>(returnOrder, undefined);
  const [dmg, setDmg] = useState("");
  useDone(state, close);
  const back = held - toCents(dmg);
  return (
    <form onSubmit={keepValues(action)} noValidate>
      <input type="hidden" name="id" value={id} />
      <div className="form-grid">
        <label className="field"><span>Damage charge (Rs., any amount)</span><input className="input" name="damage" inputMode="decimal" value={dmg} onChange={(e) => setDmg(e.target.value)} placeholder="0" /></label>
        <label className="field"><span>What is damaged?</span><input className="input" name="damageNote" maxLength={200} /></label>
        <Methods />
      </div>
      {toCents(dmg) > held && held > 0 && <div className="alert warn" style={{ marginTop: 10 }}>The damage is more than the deposit. Collect the difference.</div>}
      <div className="sum"><span>Deposit held</span><b>{fmt(held)}</b></div>
      <div className="sum big"><span>{back >= 0 ? "Give back" : "Collect"}</span><b>{fmt(Math.abs(back))}</b></div>
      <Err state={state} />
      <Foot close={close} pending={pending} label="Mark returned" />
    </form>
  );
}
export function ReturnButton(p: { id: string; held: number }) {
  return (
    <Sheet trigger="It came back" title="Return and deposit" className="btn">
      {(close) => <ReturnForm {...p} close={close} />}
    </Sheet>
  );
}

function CancelForm({ id, paid, close }: { id: string; paid: number; close: () => void }) {
  const [state, action, pending] = useActionState<OrderResult, FormData>(cancelOrder, undefined);
  useDone(state, close);
  return (
    <form onSubmit={keepValues(action)} noValidate>
      <input type="hidden" name="id" value={id} />
      <div className="form-grid">
        <label className="field full"><span>Why?</span><input className="input" name="reason" autoFocus /></label>
        <label className="field"><span>Refund (Rs.) — {fmt(paid)} was paid</span><input className="input" name="refund" inputMode="decimal" defaultValue={rs(paid)} /></label>
        <Methods />
      </div>
      <p className="meta">Money not refunded stays as income (for example, material already bought).</p>
      <Err state={state} />
      <Foot close={close} pending={pending} label="Cancel order" danger />
    </form>
  );
}
export function CancelButton(p: { id: string; paid: number }) {
  return (
    <Sheet trigger="Cancel order" title="Cancel this order" className="btn ghost">
      {(close) => <CancelForm {...p} close={close} />}
    </Sheet>
  );
}

export function PrintButton() {
  return <button type="button" className="btn ghost" onClick={() => window.print()}>Print</button>;
}
