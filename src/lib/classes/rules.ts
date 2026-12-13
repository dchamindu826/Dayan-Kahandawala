/** Class dashboard rules shared by the device (offline) and the server. */

export const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

export function nowLK(d = new Date()) {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Colombo", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23", weekday: "short" })
      .formatToParts(d)
      .map((x) => [x.type, x.value]),
  );
  const date = `${p.year}-${p.month}-${p.day}`;
  return { date, month: date.slice(0, 7), time: `${p.hour}:${p.minute}`, dow: new Date(`${date}T00:00:00Z`).getUTCDay() };
}

export const mins = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
export function t12(t: string) {
  const h = Number(t.slice(0, 2));
  return `${((h + 11) % 12) + 1}:${t.slice(3, 5)} ${h < 12 ? "AM" : "PM"}`;
}
export const monthName = (m: string) => new Date(`${m}-01T00:00:00Z`).toLocaleDateString("en-GB", { month: "long", year: "numeric", timeZone: "UTC" });
export function addMonths(m: string, n: number) {
  const d = new Date(`${m}-01T00:00:00Z`);
  d.setUTCMonth(d.getUTCMonth() + n);
  return d.toISOString().slice(0, 7);
}
export const dowOf = (date: string) => new Date(`${date}T00:00:00Z`).getUTCDay();

/** "now" from 30 minutes before the start until the end; then "done". */
export function classState(c: { dayOfWeek: number; startTime: string; endTime: string }, now = nowLK()) {
  if (c.dayOfWeek !== now.dow) return "other" as const;
  const n = mins(now.time);
  if (n < mins(c.startTime) - 30) return "later" as const;
  if (n <= mins(c.endTime)) return "now" as const;
  return "done" as const;
}

/** Dates this class met in a month (up to today). */
export function sessionsIn(month: string, dayOfWeek: number, today = nowLK().date) {
  const out: string[] = [];
  const d = new Date(`${month}-01T00:00:00Z`);
  while (d.toISOString().slice(0, 7) === month) {
    const s = d.toISOString().slice(0, 10);
    if (d.getUTCDay() === dayOfWeek && s <= today) out.push(s);
    d.setUTCDate(d.getUTCDate() + 1);
  }
  return out;
}

/** Short receipt number from the payment's UUID: RCP-7K3Q9X2M */
export function receiptNoFor(id: string) {
  let x = parseInt(id.replace(/-/g, "").slice(0, 10), 16);
  const a = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";
  let s = "";
  for (let i = 0; i < 8; i++) {
    s = a[x % 31] + s;
    x = Math.floor(x / 31);
  }
  return `RCP-${s}`;
}

/** Teacher pay for one class: fees collected minus the institute's cut. */
export function splitFees(collectedCents: number, cutPct: number) {
  const institute = Math.round((collectedCents * cutPct) / 100);
  return { institute, teacher: collectedCents - institute };
}

export type SmsKind = "attendance" | "fee" | "absent";
export type ClassSettings = {
  templates: Record<SmsKind, string>;
  send: Record<SmsKind, boolean>;
  defaultCutPct: number;
};
export const DEFAULT_SETTINGS: ClassSettings = {
  templates: {
    attendance: "Dear parent, {student} attended {class} today ({date}) at {time}. - {branch}",
    fee: "Dear parent, we received {amount} as {month} fees for {class} from {student}. Receipt {receipt}. Thank you. - {branch}",
    absent: "Dear parent, {student} did not attend {class} today ({date}). - {branch}",
  },
  send: { attendance: true, fee: true, absent: false },
  defaultCutPct: 30,
};
export const SMS_FIELDS = ["{student}", "{class}", "{date}", "{time}", "{amount}", "{month}", "{receipt}", "{branch}"];
export const fillTemplate = (tpl: string, v: Record<string, string>) => tpl.replace(/\{(\w+)\}/g, (m, k) => v[k] ?? m);
