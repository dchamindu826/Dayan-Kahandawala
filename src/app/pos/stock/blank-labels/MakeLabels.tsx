"use client";

import { useActionState } from "react";
import { keepValues } from "@/lib/keep-form";
import { makeBlankLabels, type LabelResult } from "./actions";

/** Make a run of new codes (never a repeat of an earlier run), then get the A4 PDF or the 80 mm roll. */
export default function MakeLabels({ printBase, pdfBase }: { printBase: string; pdfBase: string }) {
  const [state, action, pending] = useActionState<LabelResult, FormData>(makeBlankLabels, undefined);
  return (
    <form onSubmit={keepValues(action)} noValidate style={{ marginTop: 18 }}>
      <label className="field">
        <span>How many labels?</span>
        <input className="input" name="count" type="number" min={1} max={500} defaultValue={54} />
      </label>
      <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginTop: 8 }}>
        <span className="meta" style={{ alignSelf: "center" }}>A4 sheets of 54:</span>
        {[54, 108, 162].map((n) => (
          <button key={n} type="button" className="btn ghost sm" onClick={(e) => { const f = e.currentTarget.form; if (f) (f.elements.namedItem("count") as HTMLInputElement).value = String(n); }}>{n / 54} sheet{n > 54 ? "s" : ""}</button>
        ))}
      </div>
      {state?.error && <div className="alert" style={{ marginTop: 12 }}>{state.error}</div>}
      {state?.ok && state.batchNo && (
        <div className="made-run" role="status">
          <strong>Run #{state.batchNo} is ready</strong>
          <p className="meta">New codes only. Nothing from an earlier run is repeated.</p>
          <div className="made-actions">
            <a className="btn sm" href={`${pdfBase}?batch=${state.batchNo}`} target="_blank" rel="noopener">Open A4 PDF</a>
            <a className="btn ghost sm" href={`${pdfBase}?batch=${state.batchNo}&download=1`}>Download PDF</a>
            <a className="btn ghost sm" href={`${printBase}?batch=${state.batchNo}`}>80 mm roll</a>
          </div>
        </div>
      )}
      <button className="btn" style={{ marginTop: 14, width: "100%" }} disabled={pending}>{pending ? "Making…" : "Make new labels"}</button>
    </form>
  );
}
