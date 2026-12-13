import Link from "next/link";
import { and, asc, eq, gte, ilike, inArray, lte, or } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireUser } from "@/lib/auth";
import { classBranches, classesFor } from "@/lib/classes/queries";
import { addMonths, DAYS, monthName, nowLK, sessionsIn, t12 } from "@/lib/classes/rules";
import { systemLink } from "@/lib/urls";
import { Empty, PageHead } from "@/components/AppShell";
import { AbsentSms, MarkPresent, ParamSelect, Unmark } from "../OfficeForms";

export const metadata = { title: "Attendance" };

export default async function AttendancePage({ searchParams }: { searchParams: Promise<{ tab?: string; class?: string; date?: string; q?: string; month?: string }> }) {
  const user = await requireUser({ system: "classes", permission: "classes.attendance" });
  const sp = await searchParams;
  const tab = sp.tab === "student" ? "student" : "class";
  const now = nowLK();
  const classes = await classesFor(user, { activeOnly: true });
  const tabLink = (t: string) => `${systemLink("classes", "/attendance")}?tab=${t}`;
  let body: React.ReactNode;

  if (tab === "class") {
    if (!classes.length) body = <Empty title="No classes yet" />;
    else {
      const cur = classes.find((x) => x.c.id === sp.class) ?? classes.find((x) => x.c.dayOfWeek === now.dow) ?? classes[0];
      const c = cur.c;
      const dates = [...sessionsIn(addMonths(now.month, -1), c.dayOfWeek), ...sessionsIn(now.month, c.dayOfWeek)].reverse().slice(0, 10);
      const date = sp.date && /^\d{4}-\d{2}-\d{2}$/.test(sp.date) ? sp.date : (dates[0] ?? now.date);
      const [students, marks] = await Promise.all([
        db.select({ s: schema.students }).from(schema.enrolments).innerJoin(schema.students, eq(schema.enrolments.studentId, schema.students.id)).where(and(eq(schema.enrolments.classId, c.id), eq(schema.enrolments.active, true), eq(schema.students.active, true))).orderBy(asc(schema.students.name)),
        db.select().from(schema.attendance).where(and(eq(schema.attendance.classId, c.id), eq(schema.attendance.date, date))),
      ]);
      const mark = new Map(marks.map((m) => [m.studentId, m]));
      const absent = students.filter(({ s }) => !mark.has(s.id)).length;
      body = (
        <>
          <div className="filters glass">
            <ParamSelect name="class" label="Class" value={c.id} width={320} options={classes.map(({ c: x, branch }) => [x.id, `${x.name} · ${DAYS[x.dayOfWeek].slice(0, 3)} ${t12(x.startTime)}${classes.some((y) => y.branch !== branch) ? ` · ${branch}` : ""}`])} />
            <ParamSelect name="date" label="Date" value={date} options={(dates.includes(date) ? dates : [date, ...dates]).map((d) => [d, new Date(`${d}T00:00:00Z`).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" })])} />
            <span style={{ marginLeft: "auto" }}><AbsentSms classId={c.id} date={date} count={absent} /></span>
          </div>
          <div className="tiles">
            <div className="tile glass"><span>Present</span><strong>{students.length - absent}</strong><small>of {students.length} enrolled</small></div>
            <div className="tile glass"><span>Absent</span><strong className={absent ? "neg" : ""}>{absent}</strong></div>
          </div>
          <div className="card glass" style={{ padding: 6, overflowX: "auto" }}>
            <table className="tbl">
              <tbody>
                {students.length === 0 && <tr><td style={{ color: "var(--muted)" }}>No students enrolled.</td></tr>}
                {students.map(({ s }) => {
                  const m = mark.get(s.id);
                  return (
                    <tr key={s.id}>
                      <td><Link href={systemLink("classes", `/people/${s.id}`)} style={{ color: "var(--ink)", fontWeight: 600 }}>{s.name}</Link><div className="meta">{s.code}</div></td>
                      <td>{m ? <span className="badge ok">Present {t12(nowLK(m.at).time)}{m.how === "manual" ? " · by hand" : ""}</span> : <span className="badge late">Absent</span>}</td>
                      <td style={{ textAlign: "right" }}>{m ? <Unmark id={m.id} /> : date <= now.date && <MarkPresent classId={c.id} studentId={s.id} date={date} />}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </>
      );
    }
  } else {
    const month = sp.month && /^\d{4}-\d{2}$/.test(sp.month) ? sp.month : now.month;
    const branches = (await classBranches(user)).map((b) => b.id);
    const q = sp.q?.trim();
    const found = q
      ? await db.select().from(schema.students).where(and(inArray(schema.students.branchId, branches.length ? branches : ["00000000-0000-0000-0000-000000000000"]), or(ilike(schema.students.name, `%${q.replace(/[%_]/g, "")}%`), ilike(schema.students.code, `%${q.replace(/[%_]/g, "")}%`)))).orderBy(asc(schema.students.name)).limit(20)
      : [];
    const ids = found.map((s) => s.id);
    const [enrol, att] = ids.length
      ? await Promise.all([
          db.select({ e: schema.enrolments, c: schema.classes }).from(schema.enrolments).innerJoin(schema.classes, eq(schema.enrolments.classId, schema.classes.id)).where(and(inArray(schema.enrolments.studentId, ids), eq(schema.enrolments.active, true))),
          db.select().from(schema.attendance).where(and(inArray(schema.attendance.studentId, ids), gte(schema.attendance.date, `${month}-01`), lte(schema.attendance.date, `${month}-31`))),
        ])
      : [[], []];
    body = (
      <>
        <form className="filters glass" method="get">
          <input type="hidden" name="tab" value="student" />
          <input className="input" name="q" defaultValue={q} placeholder="Student name or STU code" style={{ height: 38, maxWidth: 300 }} autoFocus />
          <select className="input" name="month" defaultValue={month} style={{ height: 38, width: 200 }}>
            {[0, -1, -2, -3, -4, -5].map((n) => addMonths(now.month, n)).map((m) => <option key={m} value={m}>{monthName(m)}</option>)}
          </select>
          <button className="btn sm">Show</button>
        </form>
        {!q ? <Empty title="Search for a student" /> : found.length === 0 ? <Empty title="No student found" /> : found.map((s) => (
          <div key={s.id} className="card glass" style={{ overflowX: "auto" }}>
            <h2>{s.name} <span className="meta">{s.code}</span></h2>
            <table className="tbl">
              <tbody>
                {enrol.filter((x) => x.e.studentId === s.id).map(({ c }) => {
                  const ses = sessionsIn(month, c.dayOfWeek, now.date);
                  const here = new Set(att.filter((a) => a.studentId === s.id && a.classId === c.id).map((a) => a.date));
                  return (
                    <tr key={c.id}>
                      <td><b>{c.name}</b><div className="meta">{DAYS[c.dayOfWeek].slice(0, 3)} {t12(c.startTime)}</div></td>
                      <td>{ses.length ? `${ses.filter((d) => here.has(d)).length} / ${ses.length}` : "—"}</td>
                      <td><div className="codes" style={{ marginTop: 0 }}>{ses.map((d) => <span key={d} className={`code-chip ${here.has(d) ? "back" : "dmg"}`}>{d.slice(8)}</span>)}</div></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ))}
      </>
    );
  }

  return (
    <>
      <PageHead title="Attendance" />
      <div className="tabs2">
        <Link href={tabLink("class")} className={tab === "class" ? "on" : ""}>Class wise</Link>
        <Link href={tabLink("student")} className={tab === "student" ? "on" : ""}>Student wise</Link>
      </div>
      {body}
    </>
  );
}
