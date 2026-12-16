"use client";

import { useActionState, useEffect, useState } from "react";
import { keepValues } from "@/lib/keep-form";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import Sheet from "@/components/Sheet";
import { SMS_FIELDS, type ClassSettings } from "@/lib/classes/rules";
import { checkBalance, markManual, paySalary, resetTemplates, retryFailed, saveSettings, sendAbsentSms, testSms, undoSalary, unmark } from "./office-actions";
import type { CResult } from "./actions";

/** A select that sets one URL parameter (month, class, date…). */
export function ParamSelect({ name, value, options, label, width = 200 }: { name: string; value: string; options: [string, string][]; label: string; width?: number }) {
  const router = useRouter();
  const path = usePathname();
  const sp = useSearchParams();
  return (
    <select
      className="input"
      aria-label={label}
      style={{ height: 40, width }}
      value={value}
      onChange={(e) => {
        const q = new URLSearchParams(sp.toString());
        q.set(name, e.target.value);
        if (name === "class") q.delete("date");
        router.push(`${path}?${q}`);
      }}
    >
      {options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
    </select>
  );
}

function Small({ action, fields, label, className = "btn ghost sm", confirm }: { action: (s: CResult, fd: FormData) => Promise<CResult>; fields: Record<string, string>; label: string; className?: string; confirm?: string }) {
  const [s, run, pending] = useActionState<CResult, FormData>(action, undefined);
  return (
    <form action={run} style={{ display: "inline" }} onSubmit={(e) => confirm && !window.confirm(confirm) && e.preventDefault()}>
      {Object.entries(fields).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
      <button className={className} disabled={pending}>{pending ? "…" : label}</button>
      {s?.error && <span className="meta" style={{ color: "var(--bad)", marginLeft: 6 }}>{s.error}</span>}
    </form>
  );
}

export const MarkPresent = (p: { classId: string; studentId: string; date: string }) => <Small action={markManual} fields={p} label="Mark present" />;
export const Unmark = ({ id }: { id: string }) => <Small action={unmark} fields={{ id }} label="Remove" />;

export function AbsentSms({ classId, date, count }: { classId: string; date: string; count: number }) {
  const [s, run, pending] = useActionState<CResult, FormData>(sendAbsentSms, undefined);
  return (
    <form action={run} style={{ display: "flex", gap: 8, alignItems: "center" }}>
      <input type="hidden" name="classId" value={classId} />
      <input type="hidden" name="date" value={date} />
      <button className="btn ghost sm" disabled={pending || count === 0}>{pending ? "Sending…" : `SMS parents of ${count} absent`}</button>
      {s?.ok && <span className="meta">Queued for {s.id} parent{s.id === "1" ? "" : "s"}</span>}
      {s?.error && <span className="meta" style={{ color: "var(--bad)" }}>{s.error}</span>}
    </form>
  );
}

export function PaySalarySheet({ teacherId, branchId, month, name, shareCents }: { teacherId: string; branchId: string; month: string; name: string; shareCents: number }) {
  return (
    <Sheet trigger="Mark paid" title={`Pay ${name}`} className="btn sm">
      {(close) => <PayForm teacherId={teacherId} branchId={branchId} month={month} shareCents={shareCents} close={close} />}
    </Sheet>
  );
}
function PayForm({ teacherId, branchId, month, shareCents, close }: { teacherId: string; branchId: string; month: string; shareCents: number; close: () => void }) {
  const [s, run, pending] = useActionState<CResult, FormData>(paySalary, undefined);
  useEffect(() => {
    if (s?.ok) close();
  }, [s, close]);
  return (
    <form onSubmit={keepValues(run)} noValidate>
      <input type="hidden" name="teacherId" value={teacherId} />
      <input type="hidden" name="branchId" value={branchId} />
      <input type="hidden" name="month" value={month} />
      <p className="meta" style={{ marginTop: 0 }}>This is also saved as an expense (“Teacher payments”) in the Admin panel.</p>
      <div className="form-grid">
        <label className="field"><span>Amount paid (Rs.)</span><input className="input" name="amount" inputMode="decimal" defaultValue={shareCents / 100} /></label>
        <label className="field"><span>Paid by</span>
          <select className="input" name="method" defaultValue="cash"><option value="cash">Cash</option><option value="bank">Bank transfer</option><option value="card">Card</option><option value="online">Online</option></select>
        </label>
      </div>
      {s?.error && <div className="alert" style={{ marginTop: 12 }}>{s.error}</div>}
      <div className="form-foot">
        <button type="button" className="btn ghost" onClick={close}>Cancel</button>
        <button className="btn" disabled={pending}>Save payment</button>
      </div>
    </form>
  );
}
export const UndoSalary = ({ id }: { id: string }) => <Small action={undoSalary} fields={{ id }} label="Undo" confirm="Undo this salary payment? Its expense entry will be voided." />;

export function SettingsForm({ settings }: { settings: ClassSettings }) {
  const [s, run, pending] = useActionState<CResult, FormData>(saveSettings, undefined);
  const [dirty, setDirty] = useState(false);
  useEffect(() => {
    if (s?.ok) setDirty(false);
  }, [s]);
  const rows: [keyof ClassSettings["templates"], string, string][] = [
    ["attendance", "When a student is marked present", "Sent automatically at the portal"],
    ["fee", "When a fee is paid", "Sent automatically with the receipt"],
    ["absent", "Did not attend", "Sent from the attendance sheet, or after each class if switched on"],
  ];
  return (
    <form onSubmit={keepValues(run)} onChange={() => setDirty(true)} noValidate>
      {rows.map(([k, title, hint]) => (
        <div key={k} style={{ marginBottom: 16 }}>
          <label className="check" style={{ width: "fit-content", marginBottom: 6 }}><input type="checkbox" name={`send_${k}`} defaultChecked={settings.send[k]} /> <b>{title}</b> <span className="meta">— {hint}</span></label>
          <textarea className="input" name={`tpl_${k}`} defaultValue={settings.templates[k]} rows={3} style={{ height: "auto", padding: 12, fontSize: 14, lineHeight: 1.4 }} aria-label={`${title} message`} />
        </div>
      ))}
      <p className="meta">You can use: {SMS_FIELDS.join(" ")}</p>
      <label className="field" style={{ maxWidth: 260 }}><span>Default institute cut for new classes (%)</span><input className="input" name="defaultCutPct" type="number" min={0} max={100} defaultValue={settings.defaultCutPct} /></label>
      {s?.error && <div className="alert" style={{ marginTop: 12 }}>{s.error}</div>}
      <div className="form-foot" style={{ alignItems: "center" }}>
        {s?.ok && !dirty && <span className="meta" style={{ marginRight: "auto" }}>Saved.</span>}
        <button type="button" className="btn ghost" onClick={async () => { await resetTemplates(); location.reload(); }}>Reset messages</button>
        <button className="btn" disabled={pending || !dirty}>{pending ? "Saving…" : "Save"}</button>
      </div>
    </form>
  );
}

export function TestSms() {
  const [s, run, pending] = useActionState<CResult, FormData>(testSms, undefined);
  return (
    <form action={run} style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
      <input className="input" name="to" type="tel" placeholder="Your mobile" style={{ height: 38, width: 180 }} />
      <button className="btn ghost sm" disabled={pending}>{pending ? "Sending…" : "Send test SMS"}</button>
      {s?.ok && <span className="meta" style={{ color: "var(--ok)" }}>{s.id}</span>}
      {s?.error && <span className="meta" style={{ color: "var(--bad)" }}>{s.error}</span>}
    </form>
  );
}

export function GatewayButtons() {
  const [msg, setMsg] = useState("");
  return (
    <span style={{ display: "inline-flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
      <button type="button" className="btn ghost sm" onClick={async () => { const r = await checkBalance(); setMsg(r?.ok ? `Balance: ${r.id}` : (r?.error ?? "")); }}>Check balance</button>
      <button type="button" className="btn ghost sm" onClick={async () => { const r = await retryFailed(); setMsg(r?.ok ? `${r.id} message(s) queued again` : (r?.error ?? "")); }}>Retry failed</button>
      {msg && <span className="meta">{msg}</span>}
    </span>
  );
}
