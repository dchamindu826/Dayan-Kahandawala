"use client";

import { useActionState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { keepValues } from "@/lib/keep-form";
import { makeBlankLabels, type LabelResult } from "./actions";

export default function MakeLabels({ printBase }: { printBase: string }) {
  const [state, action, pending] = useActionState<LabelResult, FormData>(makeBlankLabels, undefined);
  const router = useRouter();
  useEffect(() => {
    if (state?.ok && state.batchNo) router.push(`${printBase}?batch=${state.batchNo}`);
  }, [state, router, printBase]);
  return (
    <form onSubmit={keepValues(action)} noValidate style={{ marginTop: 18 }}>
      <label className="field">
        <span>How many labels?</span>
        <input className="input" name="count" type="number" min={1} max={500} defaultValue={48} />
      </label>
      <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginTop: 8 }}>
        <span className="meta" style={{ alignSelf: "center" }}>A4 sheet of 24 stickers:</span>
        {[24, 48, 96].map((n) => (
          <button key={n} type="button" className="btn ghost sm" onClick={(e) => { const f = e.currentTarget.form; if (f) (f.elements.namedItem("count") as HTMLInputElement).value = String(n); }}>{n}</button>
        ))}
      </div>
      {state?.error && <div className="alert" style={{ marginTop: 12 }}>{state.error}</div>}
      <button className="btn" style={{ marginTop: 14, width: "100%" }} disabled={pending}>{pending ? "Making…" : "Make and print labels"}</button>
    </form>
  );
}
