"use client";

import Link from "next/link";
import { classState, monthName, nowLK, t12 } from "@/lib/classes/rules";
import { useClasses } from "@/lib/classes/client/useClasses";
import Icon from "../Icons";
import { dayMonthYear, weekday } from "@/lib/greet";

const lkr = (c: number) => `Rs. ${(c / 100).toLocaleString("en-LK", { maximumFractionDigits: 0 })}`;
const initials = (n: string) => n.split(" ").filter(Boolean).slice(0, 2).map((w) => w[0]).join("").toUpperCase();

type Links = { portal: string; people: string; student: string; timetable: string; attendance: string };
type Can = { portal: boolean; people: boolean; classes: boolean };

export default function ClassOverview({ links, can }: { links: Links; can: Can }) {
  const v = useClasses();
  const now = nowLK();
  if (!v.ready) return <div className="empty glass"><strong>Loading…</strong></div>;

  const inBranch = <T extends { branchId: string | null }>(x: T) => !v.branchId || x.branchId === v.branchId;
  const branchName = v.branches.find((b) => b.id === v.branchId)?.name;
  const classes = v.classes.filter((c) => c.active && inBranch(c));
  const today = classes.filter((c) => c.dayOfWeek === now.dow).sort((a, b) => a.startTime.localeCompare(b.startTime));
  const enrolled = (cid: string) => v.enrolments.filter((e) => e.active && e.classId === cid).length;
  const present = (cid: string) => v.attendance.filter((a) => a.classId === cid && a.date === now.date).length;
  const states = today.map((c) => classState(c, now));
  const done = states.filter((s) => s === "done").length;
  const started = today.filter((_, i) => states[i] !== "later");
  const expected = started.reduce((a, c) => a + enrolled(c.id), 0);
  const came = today.reduce((a, c) => a + present(c.id), 0);
  const onNow = today.find((_, i) => states[i] === "now");
  const next = today.find((_, i) => states[i] === "later");

  const pays = v.payments.filter((p) => !p.voidedAt && inBranch(p));
  const monthPays = pays.filter((p) => p.month === now.month);
  const due = classes.flatMap((c) =>
    v.enrolments.filter((e) => e.active && e.classId === c.id && !v.paid(e.studentId, c.id, now.month)).map((e) => ({ s: v.studentById.get(e.studentId), c })),
  ).filter((x) => x.s?.active);
  const students = v.students.filter((s) => s.active && inBranch(s));
  const teachers = new Set(classes.map((c) => c.teacherId).filter(Boolean)).size;
  const time = new Date().toLocaleTimeString("en-US", { timeZone: "Asia/Colombo", hour: "numeric", minute: "2-digit" });

  const pct = expected ? Math.round((came / expected) * 100) : null;
  const dueCents = due.reduce((a, x) => a + x.c.feeCents, 0);
  return (
    <>
      <header className="bhead">
        <div>
          <h1>Classes, {weekday()}</h1>
          <p>{dayMonthYear()}, {time}{branchName ? `, ${branchName}` : ""}</p>
        </div>
        <div className="pills">
          <span className="pill"><b>{students.length}</b> students</span>
          <span className="pill"><b>{teachers}</b> teachers</span>
          <span className="pill"><b>{classes.length}</b> classes a week</span>
        </div>
      </header>

      <div className="bento">
        <section className="bt line c2 r2">
          <div className="ch"><h2>Today&apos;s classes</h2>{can.classes && <Link href={links.timetable}>Time table</Link>}</div>
          <small className="muted">{onNow ? `On now: ${onNow.name} until ${t12(onNow.endTime)}.` : next ? `Next: ${next.name} at ${t12(next.startTime)}.` : today.length ? "No more classes today." : "No classes today."}</small>
          {today.length === 0 ? (
            <p className="muted">Nothing on the time table for {weekday()}.</p>
          ) : (
            today.map((c, i) => {
              const st = states[i];
              const n = enrolled(c.id);
              const p = present(c.id);
              return (
                <div key={c.id} className="tl">
                  <div className="tlt"><b>{t12(c.startTime)}</b><span>to {t12(c.endTime)}</span></div>
                  <div>
                    <div className="tlh">
                      <div>
                        <b>{c.name}</b>
                        <small>{[v.teacherName(c.teacherId), c.room, c.grade].filter(Boolean).join(", ")}</small>
                      </div>
                      {st === "now" ? <span className="badge today">On now</span> : st === "later" ? <span className="badge pending">Later</span> : <span className="badge">Done</span>}
                    </div>
                    <div className="track" style={{ margin: "10px 0 6px" }}><i style={{ width: `${n ? (p / n) * 100 : 0}%` }} /></div>
                    <small className="muted">{p} of {n} students in</small>
                  </div>
                </div>
              );
            })
          )}
        </section>

        <section className="bt dark" style={{ flexDirection: "row", alignItems: "center", gap: 16 }}>
          <span className={`donut${due.length ? "" : " ok"}`} style={{ fontSize: due.length > 99 ? 36 : 48 }}>{due.length}</span>
          <span style={{ display: "grid", gap: 4 }}>
            <b style={{ fontSize: 22, fontWeight: 800, fontStretch: "85%" }}>fees still due</b>
            <small>{lkr(dueCents)} for {monthName(now.month)}</small>
          </span>
        </section>

        <section className="bt sun r-bl" style={{ justifyContent: "space-between" }}>
          <b style={{ fontSize: 15 }}>Fees for {monthName(now.month)}</b>
          <span className="big">{lkr(monthPays.reduce((a, p) => a + p.amountCents, 0))}</span>
          <small>{monthPays.length} receipts so far</small>
        </section>

        <section className="bt soft" style={{ flexDirection: "row", alignItems: "center", gap: 16 }}>
          <span className="donut ok" style={{ borderColor: "var(--mag)", color: "var(--ink)" }}>{came}</span>
          <span style={{ display: "grid", gap: 4 }}>
            <b style={{ fontSize: 22, fontWeight: 800, fontStretch: "85%" }}>students in today</b>
            <small className="muted">{pct === null ? `${came} students marked present` : `${pct}% of expected, ${came} students marked present`}</small>
          </span>
        </section>

        <section className="bt dark r-tl" style={{ justifyContent: "flex-end", gap: 4 }}>
          <small>Classes today</small>
          <span className="big">{today.length}</span>
          <small>{done} done, {today.length - done} to go</small>
        </section>

        <section className="bt mag c2">
          <div className="acts4">
            {can.portal && <Link className="act" href={links.portal}><span><Icon name="qr" size={32} /></span>Student portal</Link>}
            {can.people && <Link className="act" href={links.people}><span><Icon name="plus" size={32} /></span>Register student</Link>}
            {can.classes && <Link className="act" href={links.timetable}><span><Icon name="calendar" size={32} /></span>Add class</Link>}
            <Link className="act" href={links.attendance}><span><Icon name="check" size={32} /></span>Attendance</Link>
          </div>
        </section>

        <section className="bt line c2">
          <div className="ch"><h2>Fees due for {monthName(now.month)}</h2></div>
          {due.length === 0 ? (
            <p className="muted">Every class fee for {monthName(now.month)} is paid.</p>
          ) : (
            due.slice(0, 4).map((x) => (
              <div key={`${x.s!.id}-${x.c.id}`} className="orow" style={{ padding: "6px 0" }}>
                <span className="av" style={{ borderRadius: "50%" }}>{initials(x.s!.name)}</span>
                <div>
                  {can.people ? <Link href={`${links.student}${x.s!.id}`}>{x.s!.name}</Link> : <b>{x.s!.name}</b>}
                  <small>{x.c.name}</small>
                </div>
                <b className="num">{lkr(x.c.feeCents)}</b>
              </div>
            ))
          )}
          {due.length > 4 && <small className="muted">{due.length - 4} more in Reports.</small>}
        </section>
      </div>
    </>
  );
}
