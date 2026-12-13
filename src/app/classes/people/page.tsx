import Link from "next/link";
import { and, asc, eq, ilike, inArray, or, sql, type SQL } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireUser } from "@/lib/auth";
import { classBranches, classesFor, pickBranch } from "@/lib/classes/queries";
import { DAYS, nowLK, t12 } from "@/lib/classes/rules";
import { formatPhone } from "@/lib/phone";
import { systemLink } from "@/lib/urls";
import { PageHead } from "@/components/AppShell";
import BranchPicker from "../BranchPicker";
import { StudentSheet, TeacherSheet } from "../ClassForms";

export const metadata = { title: "Students & teachers" };

export default async function People({ searchParams }: { searchParams: Promise<{ tab?: string; q?: string; branch?: string }> }) {
  const user = await requireUser({ system: "classes", permission: "classes.people" });
  const sp = await searchParams;
  const tab = sp.tab === "teachers" ? "teachers" : "students";
  const branches = await classBranches(user);
  const branchId = pickBranch(branches, sp.branch);
  const classRows = await classesFor(user, { activeOnly: true });
  const classOpts = classRows.map(({ c }) => ({ id: c.id, name: c.name, branchId: c.branchId, when: `${DAYS[c.dayOfWeek].slice(0, 3)} ${t12(c.startTime)}` }));
  const tabLink = (t: string) => `${systemLink("classes", "/people")}?${new URLSearchParams({ ...(branchId ? { branch: branchId } : {}), tab: t })}`;

  let body: React.ReactNode;
  if (tab === "teachers") {
    const [teachers, users, loads] = await Promise.all([
      db.select().from(schema.teachers).orderBy(asc(schema.teachers.name)),
      db.select({ id: schema.users.id, name: schema.users.name }).from(schema.users).where(eq(schema.users.active, true)).orderBy(asc(schema.users.name)),
      db.select({ t: schema.classes.teacherId, n: sql<number>`count(*)::int` }).from(schema.classes).where(eq(schema.classes.active, true)).groupBy(schema.classes.teacherId),
    ]);
    const load = new Map(loads.map((l) => [l.t, l.n]));
    body = (
      <>
        <div style={{ display: "flex", justifyContent: "flex-end", marginBottom: 12 }}><TeacherSheet users={users} /></div>
        <div className="card glass" style={{ padding: 6, overflowX: "auto" }}>
          <table className="tbl">
            <thead><tr><th>Teacher</th><th>Mobile</th><th>Teaches</th><th style={{ textAlign: "right" }}>Classes</th><th>Sign-in</th><th /></tr></thead>
            <tbody>
              {teachers.length === 0 && <tr><td colSpan={6} style={{ color: "var(--muted)" }}>No teachers yet.</td></tr>}
              {teachers.map((t) => (
                <tr key={t.id} style={{ opacity: t.active ? 1 : 0.5 }}>
                  <td><strong>{t.name}</strong></td>
                  <td>{t.phone ? formatPhone(t.phone) : "—"}</td>
                  <td>{t.subject ?? "—"}</td>
                  <td className="num">{load.get(t.id) ?? 0}</td>
                  <td>{t.userId ? <span className="chip">{users.find((u) => u.id === t.userId)?.name ?? "Linked"}</span> : <span className="meta">—</span>}</td>
                  <td style={{ textAlign: "right" }}><TeacherSheet t={t} users={users} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </>
    );
  } else {
    const scopeIds = branchId ? [branchId] : branches.map((b) => b.id);
    const where: SQL[] = [inArray(schema.students.branchId, scopeIds.length ? scopeIds : ["00000000-0000-0000-0000-000000000000"])];
    if (sp.q?.trim()) {
      const q = `%${sp.q.trim().replace(/[%_]/g, "")}%`;
      where.push(or(ilike(schema.students.name, q), ilike(schema.students.code, q), ilike(schema.students.parentPhone, q))!);
    }
    const month = nowLK().month;
    const rows = await db
      .select({
        s: schema.students,
        branch: schema.branches.name,
        classes: sql<number>`(select count(*)::int from enrolments e where e.student_id = ${schema.students.id} and e.active)`,
        paid: sql<number>`(select count(distinct f.class_id)::int from fee_payments f join enrolments e on e.class_id = f.class_id and e.student_id = f.student_id and e.active where f.student_id = ${schema.students.id} and f.month = ${month} and f.voided_at is null)`,
      })
      .from(schema.students)
      .innerJoin(schema.branches, eq(schema.students.branchId, schema.branches.id))
      .where(and(...where))
      .orderBy(asc(schema.students.name))
      .limit(500);
    body = (
      <>
        <form className="filters glass" method="get">
          <input type="hidden" name="tab" value="students" />
          {branchId && <input type="hidden" name="branch" value={branchId} />}
          <input className="input" name="q" defaultValue={sp.q} placeholder="Search name, STU code or parent mobile" style={{ height: 38, maxWidth: 320 }} />
          <button className="btn sm">Search</button>
          <span style={{ marginLeft: "auto", display: "flex", gap: 8 }}>
            <a className="btn ghost sm" href={`${systemLink("classes", "/cards")}?${new URLSearchParams(branchId ? { branch: branchId } : {})}`}>Print class cards</a>
            <StudentSheet branches={branches} classes={classOpts} openBase={systemLink("classes", "/people/")} />
          </span>
        </form>
        <div className="card glass" style={{ padding: 6, overflowX: "auto" }}>
          <table className="tbl">
            <thead><tr><th>Student</th><th>Code</th><th>Parent</th><th style={{ textAlign: "right" }}>Classes</th><th>This month</th>{!branchId && <th>Branch</th>}</tr></thead>
            <tbody>
              {rows.length === 0 && <tr><td colSpan={6} style={{ color: "var(--muted)" }}>No students{sp.q ? " match" : " yet"}.</td></tr>}
              {rows.map(({ s, branch, classes, paid }) => (
                <tr key={s.id} style={{ opacity: s.active ? 1 : 0.5 }}>
                  <td><Link href={systemLink("classes", `/people/${s.id}`)} style={{ color: "var(--ink)", fontWeight: 600 }}>{s.name}</Link><div className="meta">{[s.grade, s.school].filter(Boolean).join(" · ")}</div></td>
                  <td><code>{s.code}</code></td>
                  <td>{s.parentName ?? ""}<div className="meta">{s.parentPhone ? formatPhone(s.parentPhone) : "no mobile"}{s.parentPhone && !s.smsOn ? " · SMS off" : ""}</div></td>
                  <td className="num">{classes}</td>
                  <td>{classes === 0 ? "—" : paid >= classes ? <span className="badge ok">Paid</span> : <span className="badge late">{classes - paid} due</span>}</td>
                  {!branchId && <td>{branch}</td>}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </>
    );
  }

  return (
    <>
      <PageHead title="Students & teachers" actions={<BranchPicker branches={branches} value={branchId} />} />
      <div className="tabs2">
        <Link href={tabLink("students")} className={tab === "students" ? "on" : ""}>Students</Link>
        <Link href={tabLink("teachers")} className={tab === "teachers" ? "on" : ""}>Teachers</Link>
      </div>
      {body}
    </>
  );
}
