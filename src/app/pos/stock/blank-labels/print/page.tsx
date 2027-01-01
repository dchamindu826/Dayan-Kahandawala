import Link from "next/link";
import { and, asc, eq, isNull, type SQL } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireUser } from "@/lib/auth";
import { systemLink } from "@/lib/urls";
import QR from "@/components/QR";
import PrintButton from "@/components/PrintButton";
import "../../labels/labels.css";
import "./blank.css";

export const metadata = { title: "Print blank labels" };

/** Blank labels to stick on pieces before stock-in: 80 mm roll, or A4 sheets of 24 stickers. */
export default async function PrintBlankLabels({ searchParams }: { searchParams: Promise<{ batch?: string; only?: string; layout?: string }> }) {
  await requireUser({ system: "pos", permission: "pos.stock" });
  const sp = await searchParams;
  const batch = Number(sp.batch);
  const a4 = sp.layout === "a4";
  const where: SQL[] = [eq(schema.qrLabels.batchNo, Number.isInteger(batch) ? batch : -1), isNull(schema.qrLabels.voidedAt)];
  if (sp.only === "free") where.push(isNull(schema.qrLabels.itemId));
  const rows = await db.select({ code: schema.qrLabels.code }).from(schema.qrLabels).where(and(...where)).orderBy(asc(schema.qrLabels.code)).limit(1000);
  const here = systemLink("pos", "/stock/blank-labels/print");
  const q = (layout: string) => `${here}?batch=${batch}${sp.only === "free" ? "&only=free" : ""}${layout === "a4" ? "&layout=a4" : ""}`;

  return (
    <>
      <div className="no-print" style={{ display: "flex", gap: 10, alignItems: "center", marginBottom: 16, flexWrap: "wrap" }}>
        <h1 style={{ margin: 0, fontSize: 26 }}>Blank labels · run #{Number.isInteger(batch) ? batch : "?"}</h1>
        <span className="chip">{rows.length} labels</span>
        <div className="seg" role="group" aria-label="Paper">
          <Link href={q("roll")} className={a4 ? "" : "on"}>80 mm roll</Link>
          <Link href={q("a4")} className={a4 ? "on" : ""}>A4 stickers (24)</Link>
        </div>
        <span style={{ marginLeft: "auto", display: "flex", gap: 8 }}>
          <Link className="btn ghost" href={systemLink("pos", "/stock/blank-labels")}>Back</Link>
          <PrintButton label="Print labels" />
        </span>
      </div>
      {/* A4 sheets need an A4 page; the roll layout keeps the 80 mm page from labels.css */}
      {a4 && <style>{"@media print { @page { size: A4; margin: 0; } }"}</style>}
      {rows.length === 0 && <p className="meta">No labels to print in this run.</p>}
      <div className={a4 ? "blank-a4" : "labels"}>
        {rows.map((r) =>
          a4 ? (
            <div key={r.code} className="blank-sticker">
              <QR text={r.code} size={92} />
              <div><div className="stk-brand">DAYAN KAHANDAWALA</div><div className="stk-code">{r.code}</div><div className="line">Piece</div></div>
            </div>
          ) : (
            <div key={r.code} className="label">
              <QR text={r.code} size={110} />
              <div className="txt">
                <div className="brand">DAYAN KAHANDAWALA</div>
                <div className="code">{r.code}</div>
                <div className="line">Piece</div>
                <div className="line">Set</div>
              </div>
            </div>
          ),
        )}
      </div>
    </>
  );
}
