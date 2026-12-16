/** Money and date helpers. All amounts are whole cents; all business dates are Sri Lanka dates. */

export const TZ = "Asia/Colombo";

export function lkr(cents: number, opts: { sign?: boolean } = {}): string {
  const neg = cents < 0;
  const abs = Math.abs(cents) / 100;
  const s = abs.toLocaleString("en-LK", { minimumFractionDigits: abs % 1 ? 2 : 0, maximumFractionDigits: 2 });
  if (neg) return `− Rs. ${s}`;
  return `${opts.sign && cents > 0 ? "+ " : ""}Rs. ${s}`;
}

/** "1,250.50" / "1250" / "Rs 1,250" -> 125050. Returns null when it is not a positive amount. */
export function parseAmount(raw: string): number | null {
  const t = String(raw || "").replace(/rs\.?/i, "").replace(/[,\s]/g, "");
  if (!/^\d+(\.\d{1,2})?$/.test(t)) return null;
  const cents = Math.round(Number(t) * 100);
  return cents > 0 && cents < 1e12 ? cents : null;
}

/** Today's date in Sri Lanka as YYYY-MM-DD. */
export function todayLK(now = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
}

const isoDate = /^\d{4}-\d{2}-\d{2}$/;
export const isDate = (s: unknown): s is string => typeof s === "string" && isoDate.test(s) && !Number.isNaN(Date.parse(`${s}T00:00:00Z`));

export function shift(d: string, { days = 0, months = 0 }: { days?: number; months?: number }) {
  const x = new Date(`${d}T00:00:00Z`);
  if (months) x.setUTCMonth(x.getUTCMonth() + months, 1);
  if (days) x.setUTCDate(x.getUTCDate() + days);
  return x.toISOString().slice(0, 10);
}
export const monthStart = (d: string) => `${d.slice(0, 7)}-01`;
const monthEnd = (d: string) => shift(shift(monthStart(d), { months: 1 }), { days: -1 });

export const PERIODS = {
  today: "Today",
  yesterday: "Yesterday",
  week: "Last 7 days",
  month: "This month",
  last_month: "Last month",
  three_months: "Last 3 months",
  year: "This year",
  custom: "Custom",
} as const;
export type PeriodKey = keyof typeof PERIODS;

export type Range = { period: PeriodKey; from: string; to: string; label: string };

/** Resolve ?period=&from=&to= into an inclusive date range. */
export function resolveRange(sp: { period?: string; from?: string; to?: string }, fallback: PeriodKey = "month"): Range {
  const today = todayLK();
  const period = (sp.period && sp.period in PERIODS ? sp.period : fallback) as PeriodKey;
  let from = today;
  let to = today;
  switch (period) {
    case "yesterday":
      from = to = shift(today, { days: -1 });
      break;
    case "week":
      from = shift(today, { days: -6 });
      break;
    case "month":
      from = monthStart(today);
      break;
    case "last_month": {
      const lm = shift(monthStart(today), { months: -1 });
      from = lm;
      to = monthEnd(lm);
      break;
    }
    case "three_months":
      from = shift(monthStart(today), { months: -2 });
      break;
    case "year":
      from = `${today.slice(0, 4)}-01-01`;
      break;
    case "custom":
      from = isDate(sp.from) ? sp.from : monthStart(today);
      to = isDate(sp.to) ? sp.to : today;
      if (from > to) [from, to] = [to, from];
      break;
  }
  const label = period === "custom" ? `${fmtDate(from)} – ${fmtDate(to)}` : PERIODS[period];
  return { period, from, to, label };
}

/** Same length of time just before the range, for "vs previous" comparisons. */
export function previousRange(r: Range): { from: string; to: string } {
  const days = Math.round((Date.parse(r.to) - Date.parse(r.from)) / 864e5) + 1;
  // Calendar months compare with the previous calendar month up to the same day
  if (r.period === "month") {
    const from = shift(r.from, { months: -1 });
    const lastDay = monthEnd(from);
    const to = `${from.slice(0, 8)}${r.to.slice(8)}` > lastDay ? lastDay : `${from.slice(0, 8)}${r.to.slice(8)}`;
    return { from, to };
  }
  return { from: shift(r.from, { days: -days }), to: shift(r.from, { days: -1 }) };
}

export function fmtDate(d: string): string {
  return new Date(`${d}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
}

/** Every day (or month when the range is long) in the range, for charts. */
export function buckets(from: string, to: string): { unit: "day" | "month"; keys: string[] } {
  const days = Math.round((Date.parse(to) - Date.parse(from)) / 864e5) + 1;
  const keys: string[] = [];
  if (days <= 62) {
    for (let d = from; d <= to; d = shift(d, { days: 1 })) keys.push(d);
    return { unit: "day", keys };
  }
  for (let m = monthStart(from); m <= to; m = shift(m, { months: 1 })) keys.push(m.slice(0, 7));
  return { unit: "month", keys };
}

export const SOURCE_LABEL: Record<string, string> = {
  pos_rent: "Costume rent",
  pos_damage: "Damages & penalties",
  pos_sale: "Sales",
  pos_order: "Made-to-order work",
  pos_other: "Other POS",
  class_fee: "Class fees",
  manual: "Other income",
};
export const METHOD_LABEL: Record<string, string> = { cash: "Cash", bank: "Bank transfer", card: "Card", online: "Online" };

export const EXPENSE_CATEGORIES = [
  "Rent",
  "Electricity",
  "Water",
  "Phone & internet",
  "Staff salaries",
  "Teacher payments",
  "Costume making",
  "Costume repairs & cleaning",
  "Jewellery",
  "Transport",
  "Marketing",
  "SMS",
  "Maintenance",
  "Stationery",
  "Other",
];
