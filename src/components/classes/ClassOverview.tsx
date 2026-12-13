"use client";

import Link from "next/link";
import { classState, monthName, nowLK, t12 } from "@/lib/classes/rules";
import { useClasses } from "@/lib/classes/client/useClasses";
import { Hero, Stat } from "../Blocks";
import Icon from "../Icons";
import { greeting, longDate } from "@/lib/greet";

const lkr = (c: number) => `Rs. ${(c / 100).toLocaleString("en-LK", { maximumFractionDigits: 0 })}`;
const COLORS = ["#c8457a", "#2f8f6b", "#7b3f8c", "#c77d1a", "#4a6fd1", "#2f8f83"];
const initials = (n: string) => n.split(" ").filter(Boolean).slice(0, 2).map((w) => w[0]).join("").toUpperCase();

type Links = { portal: string; people: string; student: string; timetable: string; attendance: string };
type Can = { portal: boolean; people: boolean; classes: boolean };

export default function ClassOverview({ name, links, can }: { name: string; links: Links; can: Can }) {
  const v = useClasses();
  const now = nowLK();
  if (!v.ready) return <div className="empty glass"><strong>Loading…</strong></div>;

  const inBranch = <T extends { branchId: string | null }>(x: T) => !v.branchId || x.branchId === v.branchId;
  const branchName = v.branches.find((b) => b.id === v.branchId)?.name;
  const classes = v.classes.filter((c) => c.active && inBranch(c));
  const colour = new Map(classes.map((c, i) => [c.id, COLORS[i % COLORS.length]]));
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

  return (
    <>
      <Hero
        eyebrow={branchName ? `${branchName}` : "All branches"}
        title={`${greeting()}, ${name.split(" ")[0]}`}
        sub={<>{longDate()} · <b>{time}</b></>}
        line={onNow ? `On now: ${onNow.name} until ${t12(onNow.endTime)}` : next ? `Next: ${next.name} at ${t12(next.startTime)}` : today.length ? "No more classes today" : "No classes today"}
        actions={
          <>
            {can.portal && <Link className="btn" href={links.portal}><Icon name="qr" size={18} /> Student Portal</Link>}
            {can.people && <Link className="btn" href={links.people}><Icon name="plus" size={18} /> Register student</Link>}
            {can.classes && <Link className="btn" href={links.timetable}><Icon name="plus" size={18} /> Add class</Link>}
          </>
        }
      />

      <div className="stats">
        <Stat icon="calendar" label="Classes today" value={today.length} hint={`${done} done · ${today.length - done} to go`} />
        <Stat icon="check" label="Attended today" value={came} hint={expected ? `${Math.round((came / expected) * 100)}% of expected · ${came} students marked present` : `${came} students marked present`} />
        <Stat icon="users" label="Students" value={students.length} hint={`${teachers} teacher${teachers === 1 ? "" : "s"} · ${classes.length} classes`} />
        <Stat icon="cash" label="Fees this month" value={lkr(monthPays.reduce((a, p) => a + p.amountCents, 0))} hint={monthName(now.month)} />
        <Stat icon="alert" tone="warn" label="Fees still due" value={lkr(due.reduce((a, x) => a + x.c.feeCents, 0))} hint={`${due.length} class fees`} />
      </div>

      <div className="ovg">
        <section className="card glass">
          <div className="ch"><h2>Today&apos;s classes</h2>{can.classes && <Link href={links.timetable}>Time table</Link>}</div>
          {today.length === 0 ? (
            <p className="muted" style={{ margin: 0 }}>No classes today.</p>
          ) : (
            today.map((c, i) => {
              const st = states[i];
              const n = enrolled(c.id);
              const p = present(c.id);
              return (
                <div key={c.id} className="tl" style={{ ["--c" as string]: colour.get(c.id) }}>
                  <div className="tlt"><b>{t12(c.startTime)}</b><span>{t12(c.endTime)}</span></div>
                  <div>
                    <div className="tlh">
                      <div>
                        <b>{c.name}</b>
                        <small>{[v.teacherName(c.teacherId), c.room, c.grade].filter(Boolean).join(" · ")}</small>
                      </div>
                      {st === "now" ? <span className="badge today">On now</span> : st === "later" ? <span className="badge pending">Later</span> : <span className="badge ok">Done today</span>}
                    </div>
                    <div className="prog"><i style={{ width: `${n ? (p / n) * 100 : 0}%` }} /></div>
                    <small className="muted">{p} of {n} students in</small>
                  </div>
                </div>
              );
            })
          )}
        </section>

        <section className="card glass">
          <div className="ch"><h2>Fees due</h2>{due.length > 0 && <span className="badge late">{due.length}</span>}</div>
          {due.length === 0 ? (
            <p className="muted" style={{ margin: 0 }}>Every class fee for {monthName(now.month)} is paid.</p>
          ) : (
            due.slice(0, 8).map((x, i) => (
              <div key={`${x.s!.id}-${x.c.id}`} className="lrow">
                <div className="pc">
                  <span className="av" style={{ background: COLORS[i % COLORS.length] }}>{initials(x.s!.name)}</span>
                  <div>
                    {can.people ? <Link href={`${links.student}${x.s!.id}`}>{x.s!.name}</Link> : <b>{x.s!.name}</b>}
                    <small>{x.c.name}</small>
                  </div>
                </div>
                <b className="num">{lkr(x.c.feeCents)}</b>
              </div>
            ))
          )}
          {due.length > 8 && <p className="muted" style={{ margin: "10px 0 0", fontSize: 13 }}>and {due.length - 8} more — see Reports for the full list.</p>}
        </section>
      </div>
    </>
  );
}
