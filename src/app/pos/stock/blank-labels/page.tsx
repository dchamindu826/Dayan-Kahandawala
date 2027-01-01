import { desc, sql } from "drizzle-orm";
import { db } from "@/db";
import { requireUser } from "@/lib/auth";
import { systemLink } from "@/lib/urls";
import { PageHead } from "@/components/AppShell";
import StockTabs from "../StockTabs";
import MakeLabels from "./MakeLabels";

export const metadata = { title: "Blank QR labels" };

export default async function BlankLabelsPage() {
  await requireUser({ system: "pos", permission: "pos.stock" });
  const batches = (
    await db.execute<{ batch_no: number; total: number; used: number; voided: number; first: string; last: string; made: Date; by: string | null }>(sql`
      select l.batch_no, count(*)::int as total, count(l.item_id)::int as used, count(l.voided_at)::int as voided,
             min(l.code) as first, max(l.code) as last, min(l.created_at) as made, max(u.name) as by
      from qr_labels l left join users u on u.id = l.created_by
      group by l.batch_no order by l.batch_no desc limit 50`)
  ).rows;
  const free = batches.reduce((a, b) => a + b.total - b.used - b.voided, 0);
  const print = systemLink("pos", "/stock/blank-labels/print");
  const pdf = systemLink("pos", "/stock/blank-labels/pdf");

  return (
    <>
      <PageHead title="Blank QR labels" sub={`${free} printed labels still waiting for a piece`} />
      <StockTabs on="/stock/blank-labels" />
      <div className="row2" style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr) minmax(0, 1.4fr)", gap: 18, alignItems: "start" }}>
        <div className="card glass">
          <h2>How it works</h2>
          <ol className="steps-list">
            <li><b>Make labels.</b> You get an A4 PDF of 2 × 2 cm QR codes with cut lines. Print it yourself or give it to a print shop (print at 100%, not “fit to page”).</li>
            <li><b>Cut them out</b> on the dashed lines. Each code keeps a 5 mm white border.</li>
            <li><b>Stick one on each piece</b> when the costumes arrive or are made.</li>
            <li>Open <b>Stock in → Scan stuck labels</b>, pick the piece type and scan each label. The piece is in stock with that code.</li>
          </ol>
          <MakeLabels printBase={print} pdfBase={pdf} />
        </div>
        <div className="card glass" style={{ overflowX: "auto" }}>
          <h2>Printed runs</h2>
          {batches.length === 0 ? (
            <p className="meta">No blank labels yet. Make the first run on the left.</p>
          ) : (
            <table className="tbl">
              <thead><tr><th>Run</th><th>Codes</th><th style={{ textAlign: "right" }}>On pieces</th><th style={{ textAlign: "right" }}>Free</th><th /></tr></thead>
              <tbody>
                {batches.map((b) => {
                  const left = b.total - b.used - b.voided;
                  return (
                    <tr key={b.batch_no}>
                      <td><b>#{b.batch_no}</b><div className="meta">{new Date(b.made).toLocaleDateString("en-GB", { timeZone: "Asia/Colombo", dateStyle: "medium" })}{b.by ? ` · ${b.by}` : ""}</div></td>
                      <td><code>{b.first}</code> to <code>{b.last}</code></td>
                      <td className="num">{b.used}</td>
                      <td className="num">{left}</td>
                      <td style={{ textAlign: "right", whiteSpace: "nowrap" }}>
                        {left > 0 && left < b.total && <a className="btn ghost sm" href={`${pdf}?batch=${b.batch_no}&only=free`} target="_blank" rel="noopener">PDF of free ({left})</a>}{" "}
                        <a className="btn ghost sm" href={`${pdf}?batch=${b.batch_no}`} target="_blank" rel="noopener">A4 PDF</a>{" "}
                        <a className="btn ghost sm" href={`${print}?batch=${b.batch_no}`}>80 mm</a>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </>
  );
}
