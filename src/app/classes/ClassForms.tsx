"use client";

import { useActionState, useEffect } from "react";
import { keepValues } from "@/lib/keep-form";
import { useRouter } from "next/navigation";
import Sheet from "@/components/Sheet";
import { DAYS } from "@/lib/classes/rules";
import { saveClass, saveStudent, saveTeacher, voidFee, type CResult } from "./actions";

type Opt = { id: string; name: string };
const Err = ({ s }: { s: CResult }) => (s?.error ? <div className="alert" style={{ marginTop: 12 }}>{s.error}</div> : null);
function Foot({ close, pending, label }: { close: () => void; pending: boolean; label: string }) {
  return (
    <div className="form-foot">
      <button type="button" className="btn ghost" onClick={close}>Cancel</button>
      <button className="btn" disabled={pending}>{pending ? "Saving…" : label}</button>
    </div>
  );
}
function useClose(s: CResult, close: () => void, after?: (id?: string) => void) {
  useEffect(() => {
    if (s?.ok) {
      close();
      after?.(s.id);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [s]);
}

// ---------------- class ----------------
export type ClassT = { id: string; branchId: string; name: string; grade: string | null; teacherId: string | null; dayOfWeek: number; startTime: string; endTime: string; room: string | null; feeCents: number; cutPct: number; active: boolean };
export function ClassSheet({ c, branches, teachers, defaultCut, branchId }: { c?: ClassT; branches: Opt[]; teachers: Opt[]; defaultCut: number; branchId?: string | null }) {
  return (
    <Sheet trigger={c ? "Edit" : "+ New class"} title={c ? `Edit ${c.name}` : "New class"} className={c ? "btn ghost sm" : "btn"}>
      {(close) => <ClassForm c={c} branches={branches} teachers={teachers} defaultCut={defaultCut} branchId={branchId} close={close} />}
    </Sheet>
  );
}
function ClassForm({ c, branches, teachers, defaultCut, branchId, close }: { c?: ClassT; branches: Opt[]; teachers: Opt[]; defaultCut: number; branchId?: string | null; close: () => void }) {
  const [s, action, pending] = useActionState<CResult, FormData>(saveClass, undefined);
  useClose(s, close);
  if (!branches.length) return <p style={{ color: "var(--muted)" }}>Add a branch with “Classes here” ticked in the Admin panel first.</p>;
  return (
    <form onSubmit={keepValues(action)} noValidate>
      <input type="hidden" name="id" value={c?.id ?? ""} />
      <div className="form-grid">
        <label className="field full"><span>Class name</span><input className="input" name="name" defaultValue={c?.name} placeholder="Kandyan dance — beginners" autoFocus /></label>
        <label className="field"><span>Branch</span>
          <select className="input" name="branchId" defaultValue={c?.branchId ?? branchId ?? (branches.length === 1 ? branches[0].id : "")}>
            <option value="" disabled>Pick the branch</option>
            {branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
          </select>
        </label>
        <label className="field"><span>Grade / level</span><input className="input" name="grade" defaultValue={c?.grade ?? ""} placeholder="Grade 6–9" /></label>
        <label className="field"><span>Teacher</span>
          <select className="input" name="teacherId" defaultValue={c?.teacherId ?? ""}>
            <option value="">Not set</option>
            {teachers.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
          </select>
        </label>
        <label className="field"><span>Day</span>
          <select className="input" name="dayOfWeek" defaultValue={c?.dayOfWeek ?? 6}>
            {DAYS.map((d, i) => <option key={d} value={i}>{d}</option>)}
          </select>
        </label>
        <label className="field"><span>Starts</span><input className="input" type="time" name="startTime" defaultValue={c?.startTime ?? "08:00"} /></label>
        <label className="field"><span>Ends</span><input className="input" type="time" name="endTime" defaultValue={c?.endTime ?? "10:00"} /></label>
        <label className="field"><span>Hall / room</span><input className="input" name="room" defaultValue={c?.room ?? ""} placeholder="Main hall" /></label>
        <label className="field"><span>Monthly fee (Rs.)</span><input className="input" name="fee" inputMode="decimal" defaultValue={c ? c.feeCents / 100 : ""} /></label>
        <label className="field"><span>Institute cut (%) — rest goes to the teacher</span><input className="input" name="cutPct" type="number" min={0} max={100} defaultValue={c?.cutPct ?? defaultCut} /></label>
        {c && <label className="check full" style={{ width: "fit-content" }}><input type="checkbox" name="active" defaultChecked={c.active} /> Class is running</label>}
      </div>
      <Err s={s} />
      <Foot close={close} pending={pending} label={c ? "Save class" : "Create class"} />
    </form>
  );
}

// ---------------- teacher ----------------
export type TeacherT = { id: string; name: string; phone: string | null; nic: string | null; subject: string | null; userId: string | null; active: boolean };
export function TeacherSheet({ t, users }: { t?: TeacherT; users: Opt[] }) {
  return (
    <Sheet trigger={t ? "Edit" : "+ New teacher"} title={t ? `Edit ${t.name}` : "New teacher"} className={t ? "btn ghost sm" : "btn"}>
      {(close) => <TeacherForm t={t} users={users} close={close} />}
    </Sheet>
  );
}
function TeacherForm({ t, users, close }: { t?: TeacherT; users: Opt[]; close: () => void }) {
  const [s, action, pending] = useActionState<CResult, FormData>(saveTeacher, undefined);
  useClose(s, close);
  return (
    <form onSubmit={keepValues(action)} noValidate>
      <input type="hidden" name="id" value={t?.id ?? ""} />
      <div className="form-grid">
        <label className="field"><span>Name</span><input className="input" name="name" defaultValue={t?.name} autoFocus /></label>
        <label className="field"><span>Mobile</span><input className="input" name="phone" type="tel" defaultValue={t?.phone ?? ""} /></label>
        <label className="field"><span>NIC</span><input className="input" name="nic" defaultValue={t?.nic ?? ""} /></label>
        <label className="field"><span>Teaches</span><input className="input" name="subject" defaultValue={t?.subject ?? ""} placeholder="Kandyan dance" /></label>
        <label className="field full"><span>Their sign-in (optional — then they see only their own classes)</span>
          <select className="input" name="userId" defaultValue={t?.userId ?? ""}>
            <option value="">No sign-in</option>
            {users.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
          </select>
        </label>
        {t && <label className="check full" style={{ width: "fit-content" }}><input type="checkbox" name="active" defaultChecked={t.active} /> Still teaching</label>}
      </div>
      <Err s={s} />
      <Foot close={close} pending={pending} label="Save teacher" />
    </form>
  );
}

// ---------------- student ----------------
export type StudentT = { id: string; name: string; grade: string | null; school: string | null; parentName: string | null; parentPhone: string | null; branchId: string; notes: string | null; smsOn: boolean; active: boolean; classIds: string[] };
export function StudentSheet({ st, branches, classes, openBase }: { st?: StudentT; branches: Opt[]; classes: (Opt & { branchId: string; when: string })[]; openBase?: string }) {
  return (
    <Sheet trigger={st ? "Edit" : "+ New student"} title={st ? `Edit ${st.name}` : "New student"} className={st ? "btn ghost" : "btn"}>
      {(close) => <StudentForm st={st} branches={branches} classes={classes} close={close} openBase={openBase} />}
    </Sheet>
  );
}
function StudentForm({ st, branches, classes, close, openBase }: { st?: StudentT; branches: Opt[]; classes: (Opt & { branchId: string; when: string })[]; close: () => void; openBase?: string }) {
  const [s, action, pending] = useActionState<CResult, FormData>(saveStudent, undefined);
  const router = useRouter();
  useClose(s, close, (id) => !st && openBase && id && router.push(`${openBase}${id}`));
  return (
    <form onSubmit={keepValues(action)} noValidate>
      <input type="hidden" name="id" value={st?.id ?? ""} />
      <div className="form-grid">
        <label className="field full"><span>Student name</span><input className="input" name="name" defaultValue={st?.name} autoFocus /></label>
        <label className="field"><span>Grade</span><input className="input" name="grade" defaultValue={st?.grade ?? ""} /></label>
        <label className="field"><span>School</span><input className="input" name="school" defaultValue={st?.school ?? ""} /></label>
        <label className="field"><span>Parent / guardian</span><input className="input" name="parentName" defaultValue={st?.parentName ?? ""} /></label>
        <label className="field"><span>Parent mobile (SMS)</span><input className="input" name="parentPhone" type="tel" defaultValue={st?.parentPhone ?? ""} placeholder="07X XXX XXXX" /></label>
        <label className="field"><span>Branch</span>
          <select className="input" name="branchId" defaultValue={st?.branchId ?? (branches.length === 1 ? branches[0].id : "")}>
            <option value="" disabled>Pick the branch</option>
            {branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
          </select>
        </label>
        <label className="field"><span>Notes</span><input className="input" name="notes" defaultValue={st?.notes ?? ""} /></label>
        <div className="field full"><span>Classes</span>
          <div className="checks">
            {classes.length === 0 && <span className="meta">No classes yet.</span>}
            {classes.map((c) => (
              <label key={c.id} className="check"><input type="checkbox" name="classIds" value={c.id} defaultChecked={st?.classIds.includes(c.id)} /> {c.name} <span className="meta">· {c.when}</span></label>
            ))}
          </div>
        </div>
        <div className="checks full">
          <label className="check"><input type="checkbox" name="smsOn" defaultChecked={st?.smsOn ?? true} /> Send SMS to the parent</label>
          {st && <label className="check"><input type="checkbox" name="active" defaultChecked={st.active} /> Still attending</label>}
        </div>
      </div>
      <Err s={s} />
      <Foot close={close} pending={pending} label={st ? "Save" : "Add student"} />
    </form>
  );
}

export function VoidFeeSheet({ id, label }: { id: string; label: string }) {
  return (
    <Sheet trigger="Void" title={`Void ${label}?`} className="btn ghost sm">
      {(close) => <VoidFeeForm id={id} close={close} />}
    </Sheet>
  );
}
function VoidFeeForm({ id, close }: { id: string; close: () => void }) {
  const [s, action, pending] = useActionState<CResult, FormData>(voidFee, undefined);
  useClose(s, close);
  return (
    <form onSubmit={keepValues(action)} noValidate>
      <input type="hidden" name="id" value={id} />
      <p className="meta" style={{ marginTop: 0 }}>The receipt and its income entry stay in the records, crossed out. The month shows as unpaid again.</p>
      <label className="field"><span>Reason</span><input className="input" name="reason" placeholder="e.g. Paid twice — refunded" autoFocus /></label>
      <Err s={s} />
      <div className="form-foot">
        <button type="button" className="btn ghost" onClick={close}>Cancel</button>
        <button className="btn danger" disabled={pending}>Void payment</button>
      </div>
    </form>
  );
}
