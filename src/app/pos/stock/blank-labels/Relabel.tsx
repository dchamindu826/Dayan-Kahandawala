"use client";

import { useActionState, useEffect } from "react";
import Sheet from "@/components/Sheet";
import { keepValues } from "@/lib/keep-form";
import { relabelItem, type LabelResult } from "./actions";

function Form({ id, code, close }: { id: string; code: string; close: () => void }) {
  const [state, action, pending] = useActionState<LabelResult, FormData>(relabelItem, undefined);
  useEffect(() => {
    if (state?.ok) close();
  }, [state, close]);
  return (
    <form onSubmit={keepValues(action)} noValidate>
      <input type="hidden" name="itemId" value={id} />
      <p style={{ marginTop: 0 }}>Stick a new blank label on the piece and scan it. The old code <code>{code}</code> stops working, so it can&apos;t be scanned by mistake.</p>
      <label className="field"><span>New label</span><input className="input" name="code" placeholder="DK-000123" autoFocus style={{ textTransform: "uppercase" }} /></label>
      {state?.error && <div className="alert" style={{ marginTop: 12 }}>{state.error}</div>}
      <div className="form-foot">
        <button type="button" className="btn ghost" onClick={close}>Cancel</button>
        <button className="btn" disabled={pending}>{pending ? "Saving…" : "Use this label"}</button>
      </div>
    </form>
  );
}

export default function Relabel({ id, code }: { id: string; code: string }) {
  return (
    <Sheet trigger="New label" title={`New label for ${code}`} className="btn ghost sm">
      {(close) => <Form id={id} code={code} close={close} />}
    </Sheet>
  );
}
