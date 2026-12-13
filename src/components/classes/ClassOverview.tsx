"use client";

import Link from "next/link";
import { classState, nowLK, t12 } from "@/lib/classes/rules";
import { useClasses } from "@/lib/classes/client/useClasses";

const lkr = (c: number) => `Rs. ${(c / 100).toLocaleString("en-LK", { maximumFractionDigits: 0 })}`;

export default function ClassOverview({ portalHref }: { portalHref: string }) {
  const v = useClasses();
  const now = nowLK();
  if (!v.ready) return <div className="empty glass"><strong>Loading…</strong></div>;
  const inBranch = <T extends { branchId: string | null }>(x: T) => !v.branchId || x.branchId === v.branchId;
  const classes = v.classes.filter((c) => c.active && inBranch(c));
  const today = classes.filter((c) => c.dayOfWeek === now.dow).sort((a, b) => a.startTime.localeCompare(b.startTime));
  const enrolled = (cid: string) => v.enrolments.filter((e) => e.active && e.classId === cid).length;
  const present = (cid: string) => v.attendance.filter((a) => a.classId === cid && a.date === now.date).length;
  const pays = v.payments.filter((p) => !p.voidedAt && inBranch(p));
  const todayPays = pays.filter((p) => nowLK(new Date(p.paidAt)).date === now.date);
  const monthPays = pays.filter((p) => p.month === now.month);
  const dueCount = classes.reduce((a, c) => a + v.enrolments.filter((e) => e.active && e.classId === c.id && !v.paid(e.studentId, c.id, now.month)).length, 0);

  return (
    <>
      <div className="quick" style={{ marginTop: 0, marginBottom: 16 }}><Link className="btn" href={portalHref}>⌁ Open student portal</Link></div>
      <div className="tiles">
        <div className="tile glass"><span>Classes today</span><strong>{today.length}</strong><small>{today.reduce((a, c) => a + present(c.id), 0)} students marked present</small></div>
        <div className="tile glass"><span>Fees today</span><strong>{lkr(todayPays.reduce((a, p) => a + p.amountCents, 0))}</strong><small>{todayPays.length} receipts</small></div>
        <div className="tile glass"><span>Fees for this month</span><strong>{lkr(monthPays.reduce((a, p) => a + p.amountCents, 0))}</strong><small>{dueCount} class fees still due</small></div>
        <div className="tile glass"><span>Students</span><strong>{v.students.filter((s) => s.active && inBranch(s)).length}</strong><small>{classes.length} classes</small></div>
      </div>
      <div className="card glass">
        <h2>Today&apos;s classes</h2>
        {today.length === 0 ? <p className="meta" style={{ margin: 0 }}>No classes today.</p> : (
          <table className="tbl"><tbody>
            {today.map((c) => {
              const st = classState(c, now);
              return (
                <tr key={c.id}>
                  <td style={{ whiteSpace: "nowrap", width: 170 }}>{t12(c.startTime)} – {t12(c.endTime)}</td>
                  <td><b>{c.name}</b><div className="meta">{[c.room, v.teacherName(c.teacherId)].filter(Boolean).join(" · ")}</div></td>
                  <td>{present(c.id)} / {enrolled(c.id)} present</td>
                  <td>{st === "now" ? <span className="badge today">On now</span> : st === "later" ? <span className="badge pending">Later</span> : <span className="badge ok">Done</span>}</td>
                </tr>
              );
            })}
          </tbody></table>
        )}
      </div>
    </>
  );
}
