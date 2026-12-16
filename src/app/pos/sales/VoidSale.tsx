"use client";

import { useActionState, useEffect } from "react";
import { keepValues } from "@/lib/keep-form";
import Sheet from "@/components/Sheet";
import { voidSale, type VoidResult } from "./actions";

function Form({ id, code, close }: { id: string; code: string; close: () => void }) {
  const [state, action, pending] = useActionState<VoidResult, FormData>(voidSale, undefined);
  useEffect(() => {
    if (state?.ok) close();
  }, [state, close]);
  return (
    <form onSubmit={keepValues(action)} noValidate>
      <input type="hidden" name="id" value={id} />
      <p style={{ marginTop: 0 }}>Cancelling {code} puts its pieces and products back in stock and removes the money from income. Give the money back to the buyer yourself.</p>
      <label className="field"><span>Why?</span><input className="input" name="reason" placeholder="e.g. Wrong size, returned the same day" autoFocus /></label>
      {state?.error && <div className="alert" style={{ marginTop: 12 }}>{state.error}</div>}
      <div className="form-foot">
        <button type="button" className="btn ghost" onClick={close}>Keep the sale</button>
        <button className="btn danger" disabled={pending}>{pending ? "Cancelling…" : "Cancel sale"}</button>
      </div>
    </form>
  );
}

export default function VoidSale({ id, code }: { id: string; code: string }) {
  return (
    <Sheet trigger="Cancel" title={`Cancel sale ${code}`} className="btn ghost sm">
      {(close) => <Form id={id} code={code} close={close} />}
    </Sheet>
  );
}
