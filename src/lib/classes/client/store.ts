"use client";

/**
 * The portal's own copy of classes, students, attendance and fees (IndexedDB),
 * so card scans and fee receipts keep working with no internet. Same design as
 * the POS store: server tables + an outbox of changes, synced when online.
 */

import type { ClassPull } from "../server";
import { nowLK, receiptNoFor } from "../rules";

export type Cls = { id: string; branchId: string; name: string; grade: string | null; teacherId: string | null; dayOfWeek: number; startTime: string; endTime: string; room: string | null; feeCents: number; cutPct: number; active: boolean };
export type Student = { id: string; code: string; name: string; grade: string | null; school: string | null; parentName: string | null; parentPhone: string | null; branchId: string; smsOn: boolean; active: boolean };
export type Enrolment = { studentId: string; classId: string; active: boolean; since: string };
export type Att = { id: string; studentId: string; classId: string; date: string; at: string; pending?: boolean };
export type Pay = { id: string; receiptNo: string; studentId: string; classId: string; month: string; amountCents: number; method: "cash" | "bank" | "card" | "online"; branchId: string | null; paidAt: string; voidedAt: string | null; syncIssue: string | null; pending?: boolean };

type Op =
  | { id: string; deviceId: string; madeAt: string; type: "attendance.mark"; payload: { id: string; studentId: string; classId: string; date: string; at: string } }
  | { id: string; deviceId: string; madeAt: string; type: "fee.pay"; payload: { id: string; studentId: string; classId: string; month: string; amountCents: number; method: Pay["method"]; paidAt: string } };
export type Issue = { opId: string; status: "warning" | "rejected"; message: string; label: string };

type Tables = { classes: Cls[]; teachers: { id: string; name: string; subject: string | null }[]; students: Student[]; enrolments: Enrolment[]; attendance: Att[]; payments: Pay[]; branches: { id: string; name: string; hasClasses: boolean }[] };
const EMPTY: Tables = { classes: [], teachers: [], students: [], enrolments: [], attendance: [], payments: [], branches: [] };

export type View = Tables & {
  ready: boolean;
  online: boolean;
  syncing: boolean;
  signedOut: boolean;
  lastSync: string | null;
  pending: number;
  issues: Issue[];
  branchId: string | null;
  studentByCode: Map<string, Student>;
  studentById: Map<string, Student>;
  classById: Map<string, Cls>;
  teacherName: (id: string | null) => string;
  classesOf: (studentId: string) => Cls[];
  joined: (studentId: string, classId: string) => string | null;
  attended: (studentId: string, classId: string, date: string) => Att | undefined;
  paid: (studentId: string, classId: string, month: string) => Pay | undefined;
  payById: Map<string, Pay>;
};

// ---------------- IndexedDB ----------------
function idb(): Promise<IDBDatabase> {
  return new Promise((res, rej) => {
    const r = indexedDB.open("dayan-classes", 1);
    r.onupgradeneeded = () => r.result.createObjectStore("kv");
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}
async function kvGet<T>(k: string): Promise<T | undefined> {
  const d = await idb();
  return new Promise((res, rej) => {
    const q = d.transaction("kv").objectStore("kv").get(k);
    q.onsuccess = () => res(q.result as T | undefined);
    q.onerror = () => rej(q.error);
  });
}
async function kvSet(e: Record<string, unknown>) {
  const d = await idb();
  return new Promise<void>((res, rej) => {
    const t = d.transaction("kv", "readwrite");
    for (const [k, v] of Object.entries(e)) t.objectStore("kv").put(v, k);
    t.oncomplete = () => res();
    t.onerror = () => rej(t.error);
  });
}

// ---------------- state ----------------
let server: Tables = EMPTY;
let outbox: Op[] = [];
let issues: Issue[] = [];
let cursor: string | null = null;
let branchId: string | null = null;
let deviceId = "";
let key = "";
const status = { ready: false, online: true, syncing: false, signedOut: false, lastSync: null as string | null };
const subs = new Set<() => void>();
let view: View = build();
const EMPTY_VIEW = build();

export const subscribe = (f: () => void) => (subs.add(f), () => subs.delete(f));
export const getView = () => view;
export const getServerView = () => EMPTY_VIEW;
function emit() {
  view = build();
  subs.forEach((f) => f());
}

function build(): View {
  const attendance = [...server.attendance];
  const payments = [...server.payments];
  const seenAtt = new Set(attendance.map((a) => `${a.studentId}|${a.classId}|${a.date}`));
  for (const op of outbox) {
    if (op.type === "attendance.mark") {
      const k = `${op.payload.studentId}|${op.payload.classId}|${op.payload.date}`;
      if (!seenAtt.has(k)) {
        seenAtt.add(k);
        attendance.push({ ...op.payload, pending: true });
      }
    } else if (!payments.some((p) => p.id === op.payload.id)) {
      const c = server.classes.find((x) => x.id === op.payload.classId);
      payments.push({ ...op.payload, receiptNo: receiptNoFor(op.payload.id), branchId: c?.branchId ?? null, voidedAt: null, syncIssue: null, pending: true });
    }
  }
  const classById = new Map(server.classes.map((c) => [c.id, c]));
  const enrolBy = new Map<string, string[]>();
  server.enrolments.filter((e) => e.active).forEach((e) => enrolBy.set(e.studentId, [...(enrolBy.get(e.studentId) ?? []), e.classId]));
  const attIdx = new Map(attendance.map((a) => [`${a.studentId}|${a.classId}|${a.date}`, a]));
  const payIdx = new Map(payments.filter((p) => !p.voidedAt).map((p) => [`${p.studentId}|${p.classId}|${p.month}`, p]));
  const teacher = new Map(server.teachers.map((t) => [t.id, t.name]));
  return {
    ...server,
    attendance,
    payments,
    ...status,
    pending: outbox.length,
    issues,
    branchId,
    studentByCode: new Map(server.students.map((s) => [s.code.toUpperCase(), s])),
    studentById: new Map(server.students.map((s) => [s.id, s])),
    classById,
    teacherName: (id) => (id ? (teacher.get(id) ?? "") : ""),
    classesOf: (sid) => (enrolBy.get(sid) ?? []).map((id) => classById.get(id)!).filter((c) => c && c.active).sort((a, b) => a.dayOfWeek - b.dayOfWeek || a.startTime.localeCompare(b.startTime)),
    joined: (s, c) => server.enrolments.find((e) => e.studentId === s && e.classId === c)?.since ?? null,
    attended: (s, c, d) => attIdx.get(`${s}|${c}|${d}`),
    paid: (s, c, m) => payIdx.get(`${s}|${c}|${m}`),
    payById: new Map(payments.map((p) => [p.id, p])),
  };
}

let saveT: ReturnType<typeof setTimeout> | null = null;
function persist(now = false) {
  const w = () => kvSet({ [`${key}:server`]: server, [`${key}:outbox`]: outbox, [`${key}:issues`]: issues, [`${key}:cursor`]: cursor, [`${key}:branch`]: branchId }).catch(() => {});
  if (saveT) clearTimeout(saveT);
  if (now) return w();
  saveT = setTimeout(w, 300);
}

const iso = (v: unknown) => (v instanceof Date ? v.toISOString() : (v as string | null));
function merge<T>(cur: T[], inc: T[], id: (x: T) => string) {
  if (!inc.length) return cur;
  const m = new Map(cur.map((x) => [id(x), x]));
  inc.forEach((x) => m.set(id(x), x));
  return [...m.values()];
}
function applyPull(p: ClassPull) {
  const base = p.full ? EMPTY : server;
  const cutoff = new Date(Date.now() - 70 * 864e5).toISOString().slice(0, 10);
  server = {
    classes: merge(base.classes, p.classes as unknown as Cls[], (x) => x.id),
    teachers: merge(base.teachers, p.teachers, (x) => x.id),
    students: merge(base.students, p.students as unknown as Student[], (x) => x.id),
    enrolments: merge(base.enrolments, p.enrolments as unknown as Enrolment[], (x) => `${x.studentId}|${x.classId}`),
    attendance: merge(base.attendance, p.attendance.map((a) => ({ id: a.id, studentId: a.studentId, classId: a.classId, date: a.date, at: iso(a.at)! })), (x) => x.id).filter((a) => a.date >= cutoff),
    payments: merge(base.payments, p.payments.map((x) => ({ ...x, paidAt: iso(x.paidAt)!, voidedAt: iso(x.voidedAt) })) as unknown as Pay[], (x) => x.id),
    branches: p.branches,
  };
  cursor = p.serverTime;
  status.lastSync = new Date().toISOString();
}

// ---------------- sync ----------------
let flushing: Promise<void> | null = null;
async function api(path: string, init?: RequestInit) {
  const r = await fetch(path, { ...init, credentials: "same-origin", headers: { "content-type": "application/json" } });
  if (r.status === 401) {
    status.signedOut = true;
    emit();
    throw new Error("signed-out");
  }
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  status.signedOut = false;
  return r.json();
}
function labelFor(op: Op) {
  const s = server.students.find((x) => x.id === op.payload.studentId)?.name ?? "student";
  const c = server.classes.find((x) => x.id === op.payload.classId)?.name ?? "class";
  return op.type === "fee.pay" ? `Fee receipt ${receiptNoFor(op.payload.id)} — ${s}, ${c}` : `Attendance — ${s}, ${c}`;
}

export function sync(): Promise<void> {
  if (flushing) return flushing;
  if (!navigator.onLine) {
    status.online = false;
    emit();
    return Promise.resolve();
  }
  const seen = new Set(outbox.map((o) => o.id));
  flushing = (async () => {
    status.syncing = true;
    emit();
    try {
      while (outbox.length) {
        const batch = outbox.slice(0, 100);
        const { results } = (await api("/api/classes/push", { method: "POST", body: JSON.stringify({ ops: batch }) })) as { results: { id: string; status: string; message?: string }[] };
        for (const r of results) {
          const op = batch.find((o) => o.id === r.id);
          if (op && r.status !== "applied") issues = [{ opId: op.id, status: r.status as Issue["status"], message: r.message ?? "", label: labelFor(op) }, ...issues].slice(0, 50);
        }
        const done = new Set(results.map((r) => r.id));
        outbox = outbox.filter((o) => !done.has(o.id));
        persist(true);
        if (!results.length) break;
      }
      applyPull((await api(`/api/classes/pull${cursor ? `?since=${encodeURIComponent(cursor)}` : ""}`)) as ClassPull);
      status.online = true;
      persist();
    } catch (e) {
      if ((e as Error).message !== "signed-out") status.online = false;
    } finally {
      status.syncing = false;
      flushing = null;
      emit();
      // A change made while this sync was pulling missed the push; send it now rather than at the next timer
      if (status.online && !status.signedOut && outbox.some((o) => !seen.has(o.id))) setTimeout(() => void sync(), 0);
    }
  })();
  return flushing;
}

let started = false;
export async function start(opts: { userId: string; branchIds: string[] }) {
  if (started) return;
  started = true;
  key = `u:${opts.userId}`;
  deviceId = localStorage.getItem("dk-device") || crypto.randomUUID();
  localStorage.setItem("dk-device", deviceId);
  try {
    server = (await kvGet<Tables>(`${key}:server`)) ?? EMPTY;
    outbox = (await kvGet<Op[]>(`${key}:outbox`)) ?? [];
    issues = (await kvGet<Issue[]>(`${key}:issues`)) ?? [];
    cursor = (await kvGet<string>(`${key}:cursor`)) ?? null;
    branchId = (await kvGet<string>(`${key}:branch`)) ?? null;
  } catch {}
  if (branchId && opts.branchIds.length && !opts.branchIds.includes(branchId)) branchId = null;
  if (!branchId && opts.branchIds.length === 1) branchId = opts.branchIds[0];
  status.ready = true;
  status.online = navigator.onLine;
  emit();
  window.addEventListener("online", () => {
    status.online = true;
    emit();
    sync();
  });
  window.addEventListener("offline", () => {
    status.online = false;
    emit();
  });
  document.addEventListener("visibilitychange", () => (document.visibilityState === "visible" ? sync() : persist(true)));
  window.addEventListener("pagehide", () => persist(true));
  setInterval(() => sync(), 30_000);
  if ("EventSource" in window) {
    const es = new EventSource("/api/classes/live");
    es.addEventListener("changed", () => sync());
    es.onopen = () => sync();
  }
  await sync();
}

export function setBranch(id: string | null) {
  branchId = id;
  persist(true);
  emit();
}
export function dismissIssue(id: string) {
  issues = issues.filter((i) => i.opId !== id);
  persist(true);
  emit();
}

function push(op: Omit<Op, "id" | "deviceId" | "madeAt">) {
  outbox = [...outbox, { ...op, id: crypto.randomUUID(), deviceId, madeAt: new Date().toISOString() } as Op];
  persist(true);
  emit();
  sync();
}

/** Marks today's attendance (once per student, class and day). */
export function markAttendance(studentId: string, classId: string) {
  const n = nowLK();
  if (view.attended(studentId, classId, n.date)) return false;
  push({ type: "attendance.mark", payload: { id: crypto.randomUUID(), studentId, classId, date: n.date, at: new Date().toISOString() } });
  return true;
}

/** Takes a month's fee and returns the payment (for the receipt). */
export function payFee(studentId: string, classId: string, month: string, amountCents: number, method: Pay["method"]) {
  const id = crypto.randomUUID();
  push({ type: "fee.pay", payload: { id, studentId, classId, month, amountCents, method, paidAt: new Date().toISOString() } });
  return view.payById.get(id)!;
}
