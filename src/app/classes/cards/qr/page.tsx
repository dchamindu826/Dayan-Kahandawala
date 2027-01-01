import Link from "next/link";
import { and, asc, eq, inArray, isNull, sql, type SQL } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireUser } from "@/lib/auth";
import { classBranchScope } from "@/lib/classes/server";
import { systemLink } from "@/lib/urls";
import { PageHead } from "@/components/AppShell";
import MakeSheet from "./MakeSheet";

export const metadata = { title: "Student QR sheets" };

export default async function StudentQrPage() {
  const user = await requireUser({ system: "classes", permission: "classes.people" });
  const scope = classBranchScope(user);
  const inScope: SQL | undefined = scope ? inArray(schema.students.branchId, scope) : undefined;
  const [waiting, sheets, branches] = await Promise.all([
    db.select({ n: sql<number>`count(*)::int` }).from(schema.students).where(and(eq(schema.students.active, true), isNull(schema.students.qrSheetNo), inScope)),
    db.execute<{ no: number; n: number; first: string; last: string }>(sql`
      select qr_sheet_no as no, count(*)::int as n, min(code) as first, max(code) as last
      from students where qr_sheet_no is not null ${scope ? sql`and branch_id in ${scope}` : sql``}
      group by qr_sheet_no order by qr_sheet_no desc limit 60`),
    db.select({ id: schema.branches.id, name: schema.branches.name }).from(schema.branches).where(and(eq(schema.branches.hasClasses, true), scope ? inArray(schema.branches.id, scope) : undefined)).orderBy(asc(schema.branches.name)),
  ]);
  const pdf = systemLink("classes", "/cards/qr/pdf");
  const left = waiting[0]?.n ?? 0;

  return (
    <>
      <p style={{ margin: "0 0 6px" }}><Link href={systemLink("classes", "/cards")} style={{ color: "var(--brand)" }}>← Class cards</Link></p>
      <PageHead title="Student QR sheets" sub={left ? `${left} student${left > 1 ? "s" : ""} whose QR is not printed yet` : "Every student's QR is printed"} />
      <div className="row2" style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr) minmax(0, 1.4fr)", gap: 18, alignItems: "start" }}>
        <div className="card glass">
          <h2>Print new students</h2>
          <ol className="steps-list">
            <li><b>Make a sheet.</b> It takes every student whose QR was never printed, so nobody is printed twice.</li>
            <li>Open the <b>A4 PDF</b>: 2 × 2 cm QR codes, 54 on a page, with dashed cut lines. Print it at 100%, or take the PDF to a print shop.</li>
            <li>Cut on the lines and stick each code on the student&apos;s card or book. The code under the PDF title shows which students are on it.</li>
          </ol>
          <MakeSheet pdfBase={pdf} branches={branches} waiting={left} />
        </div>
        <div className="card glass" style={{ overflowX: "auto" }}>
          <h2>Printed sheets</h2>
          {sheets.rows.length === 0 ? (
            <p className="meta">No sheets yet.</p>
          ) : (
            <table className="tbl">
              <thead><tr><th>Sheet</th><th>Students</th><th style={{ textAlign: "right" }}>QR codes</th><th /></tr></thead>
              <tbody>
                {sheets.rows.map((s) => (
                  <tr key={s.no}>
                    <td><b>#{s.no}</b></td>
                    <td><code>{s.first}</code>{s.n > 1 && <> to <code>{s.last}</code></>}</td>
                    <td className="num">{s.n}</td>
                    <td style={{ textAlign: "right", whiteSpace: "nowrap" }}>
                      <a className="btn ghost sm" href={`${pdf}?sheet=${s.no}`} target="_blank" rel="noopener">A4 PDF</a>{" "}
                      <a className="btn ghost sm" href={`${pdf}?sheet=${s.no}&download=1`}>Download</a>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          <p className="meta" style={{ marginBottom: 0 }}>A lost sticker? Open the student and use <b>Print QR again</b>. They go on the next new sheet.</p>
        </div>
      </div>
    </>
  );
}
