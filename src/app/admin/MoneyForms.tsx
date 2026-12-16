"use client";

import { useActionState, useEffect } from "react";
import { keepValues } from "@/lib/keep-form";
import Sheet from "@/components/Sheet";
import { addExpense, addIncome, voidEntry } from "./money-actions";
import type { FormResult } from "./actions";

type Opt = { id: string; name: string };
const METHODS: [string, string][] = [
  ["cash", "Cash"],
  ["bank", "Bank transfer"],
  ["card", "Card"],
  ["online", "Online"],
];

function useCloseOnOk(state: FormResult, close: () => void) {
  useEffect(() => {
    if (state?.ok) close();
  }, [state, close]);
}

function Common({ branches, today }: { branches: Opt[]; today: string }) {
  return (
    <>
      <label className="field">
        <span>Date</span>
        <input className="input" type="date" name="entryDate" defaultValue={today} max={today} />
      </label>
      {branches.length > 0 ? (
        <label className="field">
          <span>Branch</span>
          <select className="input" name="branchId" defaultValue={branches.length === 1 ? branches[0].id : ""}>
            <option value="" disabled>
              Pick a branch
            </option>
            {branches.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name}
              </option>
            ))}
          </select>
        </label>
      ) : (
        <div />
      )}
    </>
  );
}

function AmountAndMethod() {
  return (
    <>
      <label className="field">
        <span>Amount (Rs.)</span>
        <input className="input" name="amount" inputMode="decimal" placeholder="0.00" />
      </label>
      <label className="field">
        <span>Paid by</span>
        <select className="input" name="method" defaultValue="cash">
          {METHODS.map(([v, l]) => (
            <option key={v} value={v}>
              {l}
            </option>
          ))}
        </select>
      </label>
    </>
  );
}

export function AddIncomeSheet({ branches, today }: { branches: Opt[]; today: string }) {
  return (
    <Sheet trigger="+ Add income" title="Add other income">
      {(close) => <IncomeForm branches={branches} today={today} close={close} />}
    </Sheet>
  );
}

function IncomeForm({ branches, today, close }: { branches: Opt[]; today: string; close: () => void }) {
  const [state, action, pending] = useActionState<FormResult, FormData>(addIncome, undefined);
  useCloseOnOk(state, close);
  return (
    <form onSubmit={keepValues(action)} noValidate>
      <p style={{ marginTop: 0, color: "var(--muted)", fontSize: 14 }}>
        Costume rent, damages and class fees are added automatically by the POS and the Class dashboard. Use this for anything else
        (event fees, sponsorships, sales).
      </p>
      <div className="form-grid">
        <Common branches={branches} today={today} />
        <label className="field full">
          <span>What is it for?</span>
          <input className="input" name="description" placeholder="e.g. Perahera performance fee" autoFocus />
        </label>
        <AmountAndMethod />
      </div>
      {state?.error && <div className="alert" style={{ marginTop: 12 }}>{state.error}</div>}
      <div className="form-foot">
        <button type="button" className="btn ghost" onClick={close}>Cancel</button>
        <button className="btn" disabled={pending}>{pending ? "Saving…" : "Save income"}</button>
      </div>
    </form>
  );
}

export function AddExpenseSheet({ branches, today, categories }: { branches: Opt[]; today: string; categories: string[] }) {
  return (
    <Sheet trigger="+ Add expense" title="Add expense">
      {(close) => <ExpenseForm branches={branches} today={today} categories={categories} close={close} />}
    </Sheet>
  );
}

function ExpenseForm({ branches, today, categories, close }: { branches: Opt[]; today: string; categories: string[]; close: () => void }) {
  const [state, action, pending] = useActionState<FormResult, FormData>(addExpense, undefined);
  useCloseOnOk(state, close);
  return (
    <form onSubmit={keepValues(action)} noValidate>
      <div className="form-grid">
        <Common branches={branches} today={today} />
        <label className="field">
          <span>Category</span>
          <input className="input" name="category" list="expense-categories" placeholder="Pick or type" autoFocus />
          <datalist id="expense-categories">
            {categories.map((c) => (
              <option key={c} value={c} />
            ))}
          </datalist>
        </label>
        <label className="field">
          <span>Paid to</span>
          <input className="input" name="paidTo" placeholder="e.g. CEB, landlord, tailor" />
        </label>
        <label className="field full">
          <span>Note (optional)</span>
          <input className="input" name="description" placeholder="e.g. November bill" />
        </label>
        <AmountAndMethod />
      </div>
      {state?.error && <div className="alert" style={{ marginTop: 12 }}>{state.error}</div>}
      <div className="form-foot">
        <button type="button" className="btn ghost" onClick={close}>Cancel</button>
        <button className="btn" disabled={pending}>{pending ? "Saving…" : "Save expense"}</button>
      </div>
    </form>
  );
}

export function VoidSheet({ kind, id, label }: { kind: "income" | "expense"; id: string; label: string }) {
  return (
    <Sheet trigger="Void" title={`Void ${label}?`} className="btn ghost sm">
      {(close) => <VoidForm kind={kind} id={id} close={close} />}
    </Sheet>
  );
}

function VoidForm({ kind, id, close }: { kind: string; id: string; close: () => void }) {
  const [state, action, pending] = useActionState<FormResult, FormData>(voidEntry, undefined);
  useCloseOnOk(state, close);
  return (
    <form onSubmit={keepValues(action)} noValidate>
      <input type="hidden" name="kind" value={kind} />
      <input type="hidden" name="id" value={id} />
      <p style={{ marginTop: 0, color: "var(--muted)", fontSize: 14 }}>
        The entry stays in the records, crossed out, and is left out of every total. This cannot be undone.
      </p>
      <label className="field">
        <span>Reason</span>
        <input className="input" name="reason" placeholder="e.g. Entered twice" autoFocus />
      </label>
      {state?.error && <div className="alert" style={{ marginTop: 12 }}>{state.error}</div>}
      <div className="form-foot">
        <button type="button" className="btn ghost" onClick={close}>Cancel</button>
        <button className="btn danger" disabled={pending}>{pending ? "Voiding…" : "Void entry"}</button>
      </div>
    </form>
  );
}
