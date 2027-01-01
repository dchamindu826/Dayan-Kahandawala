import Link from "next/link";
import { notFound } from "next/navigation";
import { and, desc, eq, gte } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireUser } from "@/lib/auth";
import { classBranches, classesFor } from "@/lib/classes/queries";
import { classBranchScope } from "@/lib/classes/server";
import { addMonths, DAYS, monthName, nowLK, sessionsIn, t12 } from "@/lib/classes/rules";
import { lkr } from "@/lib/money";
import { formatPhone } from "@/lib/phone";
import { systemLink } from "@/lib/urls";
import { PageHead } from "@/components/AppShell";
import ReprintQr from "../../cards/qr/ReprintQr";
import "../../registrations/registrations.css";
import ClassCard from "@/components/classes/ClassCard";
import { StudentSheet, VoidFeeSheet } from "../../ClassForms";

export default async function StudentPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser({ system: "classes", permission: "classes.people" });
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const s = await db.query.students.findFirst({ where: eq(schema.students.id, id) });
  const scope = classBranchScope(user);
  if (!s || (scope && !scope.includes(s.branchId))) notFound();
  const now = nowLK();
  const months = [0, -1, -2, -3].map((n) => addMonths(now.month, n));
  const [branches, allClasses, enrol, pays, att, branch] = await Promise.all([
    classBranches(user),
    classesFor(user, { activeOnly: true }),
    db.select({ e: schema.enrolments, c: schema.classes }).from(schema.enrolments).innerJoin(schema.classes, eq(schema.enrolments.classId, schema.classes.id)).where(eq(schema.enrolments.studentId, id)),
    db.select({ f: schema.feePayments, cls: schema.classes.name }).from(schema.feePayments).innerJoin(schema.classes, eq(schema.feePayments.classId, schema.classes.id)).where(eq(schema.feePayments.studentId, id)).orderBy(desc(schema.feePayments.paidAt)).limit(40),
    db.select().from(schema.attendance).where(and(eq(schema.attendance.studentId, id), gte(schema.attendance.date, `${addMonths(now.month, -3)}-01`))),
    db.query.branches.findFirst({ where: eq(schema.branches.id, s.branchId) }),
  ]);
  const active = enrol.filter((x) => x.e.active);
  const paidFor = (classId: string, m: string) => pays.find((p) => p.f.classId === classId && p.f.month === m && !p.f.voidedAt);

  return (
    <>
      <p style={{ margin: "0 0 6px" }}><Link href={systemLink("classes", "/people")} style={{ color: "var(--brand)" }}>← Students</Link></p>
      <PageHead
        title={s.name}
        sub={`${s.code} · ${[s.grade, s.school, branch?.name].filter(Boolean).join(" · ")}`}
        actions={
          <>
            <a className="btn ghost" href={`${systemLink("classes", "/cards")}?ids=${s.id}`}>Print class card</a>
            <StudentSheet
              st={{ ...s, classIds: active.map((x) => x.c.id) }}
              branches={branches}
              classes={allClasses.map(({ c }) => ({ id: c.id, name: c.name, branchId: c.branchId, when: `${DAYS[c.dayOfWeek].slice(0, 3)} ${t12(c.startTime)}` }))}
            />
          </>
        }
      />
      <div className="pos-grid">
        <div>
          <div className="card glass" style={{ overflowX: "auto" }}>
            <h2>Classes & fees</h2>
            {active.length === 0 ? (
              <p className="meta">Not enrolled in any class.</p>
            ) : (
              <table className="tbl">
                <thead><tr><th>Class</th><th>Attendance ({monthName(now.month).split(" ")[0]})</th>{months.map((m) => <th key={m}>{monthName(m).slice(0, 3)}</th>)}</tr></thead>
                <tbody>
                  {active.map(({ c }) => {
                    const ses = sessionsIn(now.month, c.dayOfWeek);
                    const here = att.filter((a) => a.classId === c.id && ses.includes(a.date)).length;
                    return (
                      <tr key={c.id}>
                        <td><strong>{c.name}</strong><div className="meta">{DAYS[c.dayOfWeek].slice(0, 3)} {t12(c.startTime)} · {lkr(c.feeCents)}/month</div></td>
                        <td>{ses.length ? `${here} / ${ses.length}` : "—"}</td>
                        {months.map((m) => {
                          const p = paidFor(c.id, m);
                          return <td key={m}>{p ? <span className="badge ok">Paid</span> : <span className="badge late">Due</span>}</td>;
                        })}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>
          <div className="card glass" style={{ overflowX: "auto" }}>
            <h2>Payments</h2>
            {pays.length === 0 ? (
              <p className="meta">No payments yet. Fees are taken at the Student portal.</p>
            ) : (
              <table className="tbl">
                <tbody>
                  {pays.map(({ f, cls }) => (
                    <tr key={f.id} className={f.voidedAt ? "voided" : ""}>
                      <td><code>{f.receiptNo}</code></td>
                      <td>{cls}<div className="meta">{monthName(f.month)} · {f.paidAt.toLocaleDateString("en-GB", { timeZone: "Asia/Colombo" })}{f.voidReason ? ` · voided: ${f.voidReason}` : ""}{f.syncIssue ? ` · ${f.syncIssue}` : ""}</div></td>
                      <td className="num">{lkr(f.amountCents)}</td>
                      <td style={{ textAlign: "right" }}>{!f.voidedAt && user.permissions.includes("classes.portal") && <VoidFeeSheet id={f.id} label={`receipt ${f.receiptNo}`} />}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>
        <div className="card glass">
          <h2>Class card</h2>
          <ClassCard code={s.code} name={s.name} grade={s.grade} branch={branch?.name ?? ""} />
          <p className="meta">Parent: {s.parentName ?? "—"} · {s.parentPhone ? formatPhone(s.parentPhone) : "no mobile"}{s.smsOn ? "" : " · SMS off"}</p>
          {s.notes && <p style={{ fontSize: 14 }}>{s.notes}</p>}
          <ReprintQr id={s.id} sheetNo={s.qrSheetNo} />
          {(s.fullName || s.whatsapp || s.phone || s.email || s.address || s.birthday || (s.details && Object.keys(s.details).length > 0)) && (
            <details className="reg-raw" style={{ marginTop: 14 }}>
              <summary>Registration details</summary>
              <dl style={{ gridTemplateColumns: "1fr" }}>
                {([["Full name", s.fullName], ["WhatsApp", s.whatsapp], ["Tele / mobile", s.phone ? formatPhone(s.phone) : null], ["E-mail", s.email], ["Address", s.address], ["Birthday and age", s.birthday]] as [string, string | null][])
                  .filter(([, v]) => v)
                  .concat(Object.entries(s.details ?? {}))
                  .map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}
              </dl>
            </details>
          )}
        </div>
      </div>
    </>
  );
}
