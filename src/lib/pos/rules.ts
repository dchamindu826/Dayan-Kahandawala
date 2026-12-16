/**
 * POS business rules. Pure functions: the same code runs on the counter device
 * (works offline) and on the server (which has the final say when syncing).
 */

// ---------- NIC ----------
export const normNic = (v: string) => String(v || "").toUpperCase().replace(/[\s-]/g, "");
/** Old NIC 123456789V / X, or new 12-digit NIC. */
export const validNic = (v: string) => /^(\d{9}[VX]|\d{12})$/.test(normNic(v));

// ---------- dates (YYYY-MM-DD, Sri Lanka) ----------
export function todayLK(now = new Date()) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Colombo", year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
}
export function addDays(d: string, n: number) {
  const x = new Date(`${d}T00:00:00Z`);
  x.setUTCDate(x.getUTCDate() + n);
  return x.toISOString().slice(0, 10);
}
/** a − b in days */
export const dayDiff = (a: string, b: string) => Math.round((Date.parse(`${a}T00:00:00Z`) - Date.parse(`${b}T00:00:00Z`)) / 864e5);
export const dateOf = (iso: string | Date) => todayLK(new Date(iso));

// ---------- bill code ----------
/** Short, readable, made on the device from the bill's UUID: B-7K3Q9X2M */
export function billCodeFor(id: string, prefix = "B") {
  // 40 bits of the UUID fit safely in a JS number
  let x = parseInt(id.replace(/-/g, "").slice(0, 10), 16);
  const alphabet = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";
  let s = "";
  for (let i = 0; i < 8; i++) {
    s = alphabet[x % 31] + s;
    x = Math.floor(x / 31);
  }
  return `${prefix}-${s}`;
}

/** Sale receipt number: S-7K3Q9X2M */
export const saleCodeFor = (id: string) => billCodeFor(id, "S");

// ---------- shapes shared with the device store ----------
export type Discount = { id: string; name: string; cond: "ALL" | "FB" | "NEW" | "TIER" | "BIG"; param: string | null; kind: "FIXED" | "PCT"; value: number; once: boolean; active: boolean; sort: number };
export type PointRule = { type: "WELCOME" | "PER_ISSUE" | "PER_PIECE" | "ON_TIME" | "LATE_DAY"; points: number; active: boolean };
export type Tier = { id: string; name: string; minPoints: number; benefit: string | null };
export type RentalLite = {
  id: string;
  billCode: string;
  customerId: string;
  issuedAt: string;
  dueDate: string;
  status: "open" | "returned" | "settled";
  discounts: { id: string; name: string; amountCents: number; manual?: boolean }[];
  items: { itemId: string; returnedAt: string | null; missing: boolean }[];
};

export const RULE_LABEL: Record<PointRule["type"], string> = {
  WELCOME: "Welcome bonus (first bill)",
  PER_ISSUE: "Every bill",
  PER_PIECE: "Every piece rented",
  ON_TIME: "Returned on time",
  LATE_DAY: "Taken away for each late day",
};
export const COND_LABEL: Record<Discount["cond"], string> = {
  ALL: "Every customer",
  FB: "Follows the Facebook page",
  NEW: "New customer (first bill)",
  TIER: "Loyalty tier at least",
  BIG: "Pieces on the bill at least",
};

// ---------- returns / lateness ----------
export function rentalState(r: RentalLite, today = todayLK()) {
  const out = r.items.filter((i) => !i.returnedAt && !i.missing).length;
  const returned = r.items.map((i) => i.returnedAt).filter(Boolean) as string[];
  const lastBack = returned.length ? dateOf(returned.sort().at(-1)!) : null;
  const ref = out ? today : (lastBack ?? today);
  const late = Math.max(0, dayDiff(ref, r.dueDate));
  return { out, done: out === 0, late, lastBack };
}

// ---------- loyalty points ----------
export type LedgerLine = { billCode: string; label: string; points: number };

export function pointsLedger(rentalsOfCustomer: RentalLite[], rules: PointRule[], today = todayLK()): LedgerLine[] {
  const on = rules.filter((r) => r.active);
  const rs = [...rentalsOfCustomer].sort((a, b) => a.issuedAt.localeCompare(b.issuedAt));
  const out: LedgerLine[] = [];
  rs.forEach((r, i) => {
    const st = rentalState(r, today);
    for (const ru of on) {
      const n = ru.points;
      if (ru.type === "WELCOME" && i === 0) out.push({ billCode: r.billCode, label: "Welcome bonus", points: n });
      if (ru.type === "PER_ISSUE") out.push({ billCode: r.billCode, label: "Bill", points: n });
      if (ru.type === "PER_PIECE") out.push({ billCode: r.billCode, label: `${r.items.length} pieces × ${n}`, points: n * r.items.length });
      if (ru.type === "ON_TIME" && st.done && st.late === 0) out.push({ billCode: r.billCode, label: "Returned on time", points: n });
      if (ru.type === "LATE_DAY" && st.late > 0) out.push({ billCode: r.billCode, label: `${st.late} day${st.late > 1 ? "s" : ""} late${st.done ? "" : " (so far)"}`, points: -n * st.late });
    }
  });
  return out;
}

export const pointsOf = (ledger: LedgerLine[]) => Math.max(0, ledger.reduce((a, l) => a + l.points, 0));
export const tierOf = (pts: number, tiers: Tier[]) => [...tiers].sort((a, b) => b.minPoints - a.minPoints).find((t) => pts >= t.minPoints) ?? null;
export const nextTier = (pts: number, tiers: Tier[]) => [...tiers].sort((a, b) => a.minPoints - b.minPoints).find((t) => t.minPoints > pts) ?? null;

// ---------- discounts ----------
export type DiscountLine = { id: string; name: string; label: string; amountCents: number; on: boolean; eligible: boolean; why: string; manual: boolean };

/**
 * Which discounts apply to a bill. Eligible ones are on unless the cashier turned
 * them off; not-eligible ones can be forced on (marked manual, kept in the audit).
 */
export function discountsFor(args: {
  discounts: Discount[];
  tiers: Tier[];
  pastRentals: RentalLite[];
  points: number;
  fb: boolean;
  pieces: number;
  rentCents: number;
  off?: string[];
  force?: string[];
}): { lines: DiscountLine[]; totalCents: number; netCents: number } {
  const { discounts, tiers, pastRentals, points, fb, pieces, rentCents, off = [], force = [] } = args;
  const tier = tierOf(points, tiers);
  let left = rentCents;
  const lines: DiscountLine[] = [];
  for (const d of [...discounts].filter((x) => x.active).sort((a, b) => a.sort - b.sort)) {
    let ok = true;
    let why = "";
    if (d.cond === "FB") [ok, why] = [fb, "Not marked as a Facebook follower"];
    else if (d.cond === "NEW") [ok, why] = [pastRentals.length === 0, "Not a new customer"];
    else if (d.cond === "BIG") [ok, why] = [pieces >= Number(d.param || 0), `Needs ${d.param}+ pieces (${pieces} now)`];
    else if (d.cond === "TIER") {
      const need = tiers.find((t) => t.id === d.param);
      ok = !!(tier && need && tier.minPoints >= need.minPoints);
      why = `Needs ${need?.name ?? "?"} tier — customer is ${tier?.name ?? "new"}`;
    }
    if (ok && d.once && pastRentals.some((r) => r.discounts.some((x) => x.id === d.id))) [ok, why] = [false, "Already used once by this customer"];
    const on = ok ? !off.includes(d.id) : force.includes(d.id);
    const raw = d.kind === "PCT" ? Math.round((rentCents * d.value) / 100) : d.value;
    const amt = on ? Math.max(0, Math.min(raw, left)) : 0;
    left -= amt;
    lines.push({ id: d.id, name: d.name, label: d.kind === "PCT" ? `${d.value}%` : `Rs. ${(d.value / 100).toLocaleString("en-LK")}`, amountCents: amt, on, eligible: ok, why, manual: on && !ok });
  }
  const totalCents = lines.reduce((a, l) => a + l.amountCents, 0);
  return { lines, totalCents, netCents: Math.max(0, rentCents - totalCents) };
}

// ---------- settlement ----------
export function settlementFor(args: { depositCents: number; items: { itemId: string; returnedAt: string | null; missing: boolean; damageCents: number }[]; valueOf: (itemId: string) => number }) {
  const damageCents = args.items.reduce((a, i) => a + (i.damageCents || 0), 0);
  const missingItemIds = args.items.filter((i) => !i.returnedAt).map((i) => i.itemId);
  const missingCents = missingItemIds.reduce((a, id) => a + args.valueOf(id), 0);
  return { depositCents: args.depositCents, damageCents, missingCents, missingItemIds, refundCents: args.depositCents - damageCents - missingCents };
}

/** Default loyalty setup on a new install (editable in Loyalty settings). */
export const DEFAULT_DISCOUNTS: Omit<Discount, "id">[] = [
  { name: "Facebook follower", cond: "FB", param: null, kind: "FIXED", value: 100000, once: false, active: true, sort: 1 },
  { name: "Welcome — first rental", cond: "NEW", param: null, kind: "FIXED", value: 50000, once: true, active: true, sort: 2 },
  { name: "Gold tier and above", cond: "TIER", param: "Gold", kind: "PCT", value: 10, once: false, active: true, sort: 3 },
  { name: "Big order (15+ pieces)", cond: "BIG", param: "15", kind: "PCT", value: 5, once: false, active: false, sort: 4 },
];
export const DEFAULT_RULES: PointRule[] = [
  { type: "WELCOME", points: 20, active: true },
  { type: "PER_ISSUE", points: 10, active: true },
  { type: "PER_PIECE", points: 1, active: true },
  { type: "ON_TIME", points: 15, active: true },
  { type: "LATE_DAY", points: 5, active: true },
];
export const DEFAULT_TIERS = [
  { name: "Bronze", minPoints: 0, benefit: "—" },
  { name: "Silver", minPoints: 100, benefit: "1 extra rental day free" },
  { name: "Gold", minPoints: 250, benefit: "Priority booking for new sets" },
  { name: "Platinum", minPoints: 500, benefit: "2 extra rental days free + priority booking" },
];
