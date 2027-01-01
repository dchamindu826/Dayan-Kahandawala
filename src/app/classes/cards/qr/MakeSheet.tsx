"use client";

import { useActionState } from "react";
import { keepValues } from "@/lib/keep-form";
import { makeStudentQrSheet, type SheetResult } from "./actions";

export default function MakeSheet({ pdfBase, branches, waiting }: { pdfBase: string; branches: { id: string; name: string }[]; waiting: number }) {
  const [state, action, pending] = useActionState<SheetResult, FormData>(makeStudentQrSheet, undefined);
  return (
    <form onSubmit={keepValues(action)} noValidate style={{ marginTop: 16 }}>
      {branches.length > 1 && (
        <label className="field">
          <span>Branch</span>
          <select className="input" name="branchId" defaultValue="">
            <option value="">All my branches</option>
            {branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
          </select>
        </label>
      )}
      {state?.error && <div className="alert" style={{ marginTop: 12 }}>{state.error}</div>}
      {state?.ok && state.sheetNo && (
        <div className="made-run" role="status">
          <strong>Sheet #{state.sheetNo}: {state.count} student{state.count === 1 ? "" : "s"}</strong>
          <p className="meta">These students won&apos;t be on any later sheet.</p>
          <div className="made-actions">
            <a className="btn sm" href={`${pdfBase}?sheet=${state.sheetNo}`} target="_blank" rel="noopener">Open A4 PDF</a>
            <a className="btn ghost sm" href={`${pdfBase}?sheet=${state.sheetNo}&download=1`}>Download PDF</a>
          </div>
        </div>
      )}
      <button className="btn" style={{ marginTop: 14, width: "100%" }} disabled={pending || waiting === 0}>{pending ? "Making…" : waiting ? `Make sheet of ${waiting} new student${waiting > 1 ? "s" : ""}` : "Nothing new to print"}</button>
    </form>
  );
}
