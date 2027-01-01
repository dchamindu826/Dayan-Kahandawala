import { and, asc, eq, inArray, type SQL } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireUser } from "@/lib/auth";
import { classBranchScope } from "@/lib/classes/server";
import ClassCard from "@/components/classes/ClassCard";
import PrintButton from "@/components/PrintButton";
import { systemLink } from "@/lib/urls";
import "./cards.css";

export const metadata = { title: "Class cards" };

/** Print class cards: ID-card size on A4 (cut out), or one per 80 mm thermal label. */
export default async function Cards({ searchParams }: { searchParams: Promise<{ ids?: string; class?: string; branch?: string; format?: string }> }) {
  const user = await requireUser({ system: "classes", permission: "classes.people" });
  const sp = await searchParams;
  const uuid = /^[0-9a-f-]{36}$/;
  const scope = classBranchScope(user);
  const where: SQL[] = [eq(schema.students.active, true)];
  if (scope) where.push(inArray(schema.students.branchId, scope));
  if (sp.ids) where.push(inArray(schema.students.id, sp.ids.split(",").filter((x) => uuid.test(x))));
  if (sp.branch && uuid.test(sp.branch)) where.push(eq(schema.students.branchId, sp.branch));
  if (sp.class && uuid.test(sp.class)) where.push(inArray(schema.students.id, db.select({ id: schema.enrolments.studentId }).from(schema.enrolments).where(and(eq(schema.enrolments.classId, sp.class), eq(schema.enrolments.active, true)))));
  const rows = await db
    .select({ s: schema.students, branch: schema.branches.name })
    .from(schema.students)
    .innerJoin(schema.branches, eq(schema.students.branchId, schema.branches.id))
    .where(and(...where))
    .orderBy(asc(schema.students.name))
    .limit(500);
  const thermal = sp.format === "thermal";
  const q = (f: string) => `?${new URLSearchParams({ ...Object.fromEntries(Object.entries(sp).filter(([k, v]) => v && k !== "format")), ...(f ? { format: f } : {}) } as Record<string, string>)}`;

  return (
    <>
      <div className="no-print" style={{ display: "flex", gap: 10, alignItems: "center", marginBottom: 16, flexWrap: "wrap" }}>
        <h1 style={{ margin: 0, fontSize: 26 }}>Class cards</h1>
        <span className="chip">{rows.length} cards</span>
        <div className="seg">
          <a href={q("")} className={thermal ? "" : "on"} style={{ padding: "6px 12px", borderRadius: 9, textDecoration: "none", fontWeight: 600, fontSize: 13, color: thermal ? "var(--muted)" : "var(--brand)", background: thermal ? "transparent" : "var(--card)" }}>A4 sheet (cut out)</a>
          <a href={q("thermal")} className={thermal ? "on" : ""} style={{ padding: "6px 12px", borderRadius: 9, textDecoration: "none", fontWeight: 600, fontSize: 13, color: thermal ? "var(--brand)" : "var(--muted)", background: thermal ? "var(--card)" : "transparent" }}>80 mm printer</a>
        </div>
        <span style={{ marginLeft: "auto", display: "flex", gap: 8 }}>
          <a className="btn ghost" href={systemLink("classes", "/cards/qr")}>QR sheets (A4 PDF)</a>
          <PrintButton label="Print cards" />
        </span>
      </div>
      <div className={`cards ${thermal ? "thermal" : "a4"}`}>
        {rows.map(({ s, branch }) => <ClassCard key={s.id} code={s.code} name={s.name} grade={s.grade} branch={branch} />)}
      </div>
    </>
  );
}
