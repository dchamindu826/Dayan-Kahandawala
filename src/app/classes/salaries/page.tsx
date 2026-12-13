import { and, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireUser } from "@/lib/auth";
import { classBranches, classesFor, pickBranch } from "@/lib/classes/queries";
import { monthReport } from "@/lib/classes/report";
import { addMonths, monthName, nowLK } from "@/lib/classes/rules";
import { lkr } from "@/lib/money";
import { Empty, PageHead, Tile } from "@/components/AppShell";
import { ParamSelect, PaySalarySheet, UndoSalary } from "../OfficeForms";

export const metadata = { title: "Salaries" };

export default async function Salaries({ searchParams }: { searchParams: Promise<{ month?: string; branch?: string }> }) {
  const user = await requireUser({ system: "classes", permission: "classes.salaries" });
  const sp = await searchParams;
  const now = nowLK();
  const month = sp.month && /^\d{4}-\d{2}$/.test(sp.month) ? sp.month : now.month;
  const branches = await classBranches(user);
  // Without a choice, open the first branch that has classes
  const withClasses = new Set((await classesFor(user)).map((r) => r.c.branchId));
  const branchId = pickBranch(branches, sp.branch) ?? branches.find((b) => withClasses.has(b.id))?.id ?? branches[0]?.id ?? null;
  const rows = branchId ? await monthReport(user, month, branchId) : [];
  const paid = branchId ? await db.select().from(schema.salaryPayments).where(and(eq(schema.salaryPayments.branchId, branchId), eq(schema.salaryPayments.month, month))) : [];
  const byTeacher = new Map<string, { name: string; lines: typeof rows }>();
  for (const r of rows) {
    if (!r.c.teacherId) continue;
    const t = byTeacher.get(r.c.teacherId) ?? { name: r.teacher ?? "Teacher", lines: [] };
    t.lines.push(r);
    byTeacher.set(r.c.teacherId, t);
  }
  const teachers = [...byTeacher.entries()].map(([id, t]) => ({ id, ...t, share: t.lines.reduce((a, l) => a + l.teacherShare, 0), collected: t.lines.reduce((a, l) => a + l.collected, 0), rec: paid.find((p) => p.teacherId === id) }));

  return (
    <>
      <PageHead
        title="Salaries"
        sub="Teacher pay = fees collected for their classes − the institute's cut (set per class)"
        actions={
          <>
            {branches.length > 1 && branchId && <ParamSelect name="branch" label="Branch" value={branchId} options={branches.map((b) => [b.id, b.name])} />}
            <ParamSelect name="month" label="Month" value={month} options={Array.from({ length: 12 }, (_, i) => addMonths(now.month, -i)).map((m) => [m, monthName(m)])} />
          </>
        }
      />
      <div className="tiles">
        <Tile label="To pay teachers" value={lkr(teachers.reduce((a, t) => a + t.share, 0))} hint={monthName(month)} />
        <Tile label="Institute keeps" value={lkr(rows.reduce((a, r) => a + r.institute, 0))} />
        <Tile label="Paid" value={`${teachers.filter((t) => t.rec).length} / ${teachers.length}`} hint={lkr(paid.reduce((a, p) => a + p.amountCents, 0))} />
      </div>
      {rows.some((r) => !r.c.teacherId) && <div className="alert warn" style={{ marginBottom: 14 }}>Some classes have no teacher set, so their fees are not in anyone&apos;s pay: {rows.filter((r) => !r.c.teacherId).map((r) => r.c.name).join(", ")}</div>}
      {teachers.length === 0 ? <Empty title="No teachers with classes here" /> : (
        <div className="grid2">
          {teachers.map((t) => (
            <div key={t.id} className="card glass">
              <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 8 }}>
                <span className="avatar">{t.name.slice(0, 1)}</span>
                <h2 style={{ margin: 0, flex: 1 }}>{t.name}</h2>
                {t.rec ? (
                  <span style={{ display: "flex", gap: 6, alignItems: "center" }}><span className="badge ok">Paid {lkr(t.rec.amountCents)} · {t.rec.paidAt.toLocaleDateString("en-GB", { timeZone: "Asia/Colombo", day: "numeric", month: "short" })}</span><UndoSalary id={t.rec.id} /></span>
                ) : (
                  branchId && <PaySalarySheet teacherId={t.id} branchId={branchId} month={month} name={t.name} shareCents={t.share} />
                )}
              </div>
              <table className="tbl">
                <thead><tr><th>Class</th><th style={{ textAlign: "right" }}>Collected</th><th style={{ textAlign: "right" }}>Cut</th><th style={{ textAlign: "right" }}>Teacher</th></tr></thead>
                <tbody>
                  {t.lines.map((l) => (
                    <tr key={l.c.id}><td>{l.c.name}<div className="meta">{l.paidCount}/{l.enrolled} paid</div></td><td className="num">{lkr(l.collected)}</td><td className="num">{l.c.cutPct}%</td><td className="num">{lkr(l.teacherShare)}</td></tr>
                  ))}
                  <tr><td><b>Total</b></td><td className="num">{lkr(t.collected)}</td><td /><td className="num"><b>{lkr(t.share)}</b></td></tr>
                </tbody>
              </table>
            </div>
          ))}
        </div>
      )}
    </>
  );
}
