"use client";

import { useActionState } from "react";
import { reprintStudentQr, type SheetResult } from "./actions";

/** Puts this student on the next QR sheet again (lost or damaged sticker). */
export default function ReprintQr({ id, sheetNo }: { id: string; sheetNo: number | null }) {
  const [state, action, pending] = useActionState<SheetResult, FormData>(reprintStudentQr, undefined);
  if (sheetNo === null || state?.ok) return <p className="meta" style={{ margin: "8px 0 0" }}>QR sticker: goes on the next new QR sheet.</p>;
  return (
    <form action={action} style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 8, flexWrap: "wrap" }}>
      <input type="hidden" name="id" value={id} />
      <span className="meta">QR sticker printed on sheet #{sheetNo}.</span>
      <button className="btn ghost sm" disabled={pending}>Print QR again</button>
      {state?.error && <span className="bad-text">{state.error}</span>}
    </form>
  );
}
