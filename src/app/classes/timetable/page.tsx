import { asc, eq, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireUser } from "@/lib/auth";
import { classBranches, classesFor, pickBranch } from "@/lib/classes/queries";
import { getClassSettings } from "@/lib/classes/sms";
import { DAYS, t12 } from "@/lib/classes/rules";
import { lkr } from "@/lib/money";
import { systemLink } from "@/lib/urls";
import { Empty, PageHead } from "@/components/AppShell";
import BranchPicker from "../BranchPicker";
import { ClassSheet } from "../ClassForms";

export const metadata = { title: "Classes & time table" };

export default async function Timetable({ searchParams }: { searchParams: Promise<{ branch?: string }> }) {
  const user = await requireUser({ system: "classes", permission: "classes.classes" });
  const sp = await searchParams;
  const branches = await classBranches(user);
  const branchId = pickBranch(branches, sp.branch);
  const [rows, teachers, settings, counts] = await Promise.all([
    classesFor(user, { branchId }),
    db.select({ id: schema.teachers.id, name: schema.teachers.name }).from(schema.teachers).where(eq(schema.teachers.active, true)).orderBy(asc(schema.teachers.name)),
    getClassSettings(),
    db.select({ classId: schema.enrolments.classId, n: sql<number>`count(*)::int` }).from(schema.enrolments).where(eq(schema.enrolments.active, true)).groupBy(schema.enrolments.classId),
  ]);
  const enrolled = new Map(counts.map((c) => [c.classId, c.n]));
  const canEdit = user.permissions.includes("classes.classes");
  const active = rows.filter((r) => r.c.active);

  return (
    <>
      <PageHead
        title="Classes & time table"
        sub={branchId ? branches.find((b) => b.id === branchId)?.name : "All branches"}
        actions={
          <>
            <BranchPicker branches={branches} value={branchId} />
            {canEdit && <ClassSheet branches={branches} teachers={teachers} defaultCut={settings.defaultCutPct} branchId={branchId} />}
          </>
        }
      />
      {rows.length === 0 ? (
        <Empty title="No classes yet">Add each weekly class with its day, time, monthly fee and the institute&apos;s cut.</Empty>
      ) : (
        <>
          <div className="week">
            {DAYS.map((d, i) => (
              <div key={d} className="day glass">
                <strong>{d}</strong>
                {active.filter((r) => r.c.dayOfWeek === i).map((r) => (
                  <div key={r.c.id} className="slot">
                    <span className="time">{t12(r.c.startTime)} – {t12(r.c.endTime)}</span>
                    <b>{r.c.name}</b>
                    <small>{[r.c.room, r.teacher, !branchId && r.branch].filter(Boolean).join(" · ")}</small>
                  </div>
                ))}
              </div>
            ))}
          </div>
          <div className="card glass" style={{ padding: 6, overflowX: "auto", marginTop: 18 }}>
            <table className="tbl">
              <thead><tr><th>Class</th><th>When</th><th>Teacher</th><th style={{ textAlign: "right" }}>Students</th><th style={{ textAlign: "right" }}>Fee / month</th><th style={{ textAlign: "right" }}>Institute cut</th><th /></tr></thead>
              <tbody>
                {rows.map(({ c, teacher, branch }) => (
                  <tr key={c.id} style={{ opacity: c.active ? 1 : 0.5 }}>
                    <td><strong>{c.name}</strong><div className="meta">{[c.grade, c.room, branch].filter(Boolean).join(" · ")}{c.active ? "" : " · stopped"}</div></td>
                    <td style={{ whiteSpace: "nowrap" }}>{DAYS[c.dayOfWeek].slice(0, 3)} {t12(c.startTime)}–{t12(c.endTime)}</td>
                    <td>{teacher ?? "—"}</td>
                    <td className="num">{enrolled.get(c.id) ?? 0}</td>
                    <td className="num">{lkr(c.feeCents)}</td>
                    <td className="num">{c.cutPct}%</td>
                    <td style={{ textAlign: "right", whiteSpace: "nowrap" }}>
                      {canEdit && <ClassSheet c={c} branches={branches} teachers={teachers} defaultCut={settings.defaultCutPct} />}{" "}
                      <a className="btn ghost sm" href={`${systemLink("classes", "/cards")}?class=${c.id}`}>Cards</a>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </>
  );
}
