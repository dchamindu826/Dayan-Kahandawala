"use client";

/**
 * The counter's own copy of the POS data, kept in IndexedDB so the counter keeps
 * working with no internet.
 *
 *  server tables  ← pulled from /api/pos/pull (full first time, then only changes)
 *  outbox         ← every change made here (issue, return, settle, customer), in order
 *  view           = server tables + outbox applied on top (what the screens show)
 *
 * When online the outbox is sent to /api/pos/push. Each change has its own id, so
 * sending it twice never doubles anything. /api/pos/live tells us when another
 * device changed something, and we pull right away.
 */

import type { PullResult } from "../server";
import type { Discount, PointRule, Tier } from "../rules";
import { billCodeFor, normNic, saleCodeFor, settlementFor, todayLK } from "../rules";

// ---------------------------------------------------------------- types
export type Category = PullResult["categories"][number];
export type CSet = PullResult["sets"][number];
export type Part = PullResult["parts"][number];
export type Item = { id: string; code: string; partId: string; branchId: string | null; costCents: number; status: "in_stock" | "rented" | "damaged" | "lost" | "retired" | "sold"; note: string | null };
export type Customer = { id: string; nic: string; name: string; phone: string | null; fbFollower: boolean; notes: string | null; local?: boolean };
export type RentalLine = { itemId: string; returnedAt: string | null; missing: boolean; damageCents: number; damageNote: string | null };
export type Rental = {
  id: string;
  billCode: string;
  customerId: string;
  branchId: string | null;
  event: string | null;
  outDate: string;
  days: number;
  dueDate: string;
  rentCents: number;
  discountCents: number;
  netRentCents: number;
  depositCents: number;
  discounts: { id: string; name: string; amountCents: number; manual?: boolean }[];
  method: "cash" | "bank" | "card" | "online";
  status: "open" | "returned" | "settled";
  settlement: { depositCents: number; damageCents: number; missingCents: number; missingItemIds: string[]; refundCents: number } | null;
  settledAt: string | null;
  syncIssue: string | null;
  issuedAt: string;
  createdBy: string | null;
  items: RentalLine[];
  pending?: boolean;
};

export type Product = { id: string; code: string; name: string; priceCents: number; stockQty: number; lowAt: number; active: boolean };
export type SaleLine =
  | { kind: "piece"; itemId: string; description: string; qty: 1; unitCents: number }
  | { kind: "product"; productId: string; description: string; qty: number; unitCents: number }
  | { kind: "custom"; description: string; qty: number; unitCents: number };
export type Sale = {
  id: string;
  code: string;
  branchId: string | null;
  buyerName: string | null;
  buyerPhone: string | null;
  subtotalCents: number;
  discountCents: number;
  totalCents: number;
  method: Rental["method"];
  note: string | null;
  soldAt: string;
  createdBy: string | null;
  syncIssue: string | null;
  voidedAt: string | null;
  voidReason: string | null;
  lines: { kind: SaleLine["kind"]; itemId?: string | null; productId?: string | null; description: string; qty: number; unitCents: number }[];
  pending?: boolean;
};
export type SalePayload = {
  id: string;
  branchId: string | null;
  buyerName?: string | null;
  buyerPhone?: string | null;
  lines: SaleLine[];
  discountCents: number;
  method: Rental["method"];
  note?: string | null;
  soldAt: string;
};

export type CustomerIn = { nic: string; name: string; phone?: string | null; fbFollower?: boolean; notes?: string | null };
export type IssuePayload = {
  id: string;
  branchId: string | null;
  customer: CustomerIn;
  event?: string | null;
  outDate: string;
  days: number;
  dueDate: string;
  itemIds: string[];
  rentCents: number;
  discounts: { id: string; name: string; amountCents: number; manual?: boolean }[];
  depositCents: number;
  method: Rental["method"];
  issuedAt: string;
};
export type ReturnPayload = { rentalId: string; returnedAt: string; items: { itemId: string; damageCents: number; damageNote?: string | null; needsRepair?: boolean }[] };
export type Op =
  | { id: string; deviceId: string; madeAt: string; type: "rental.issue"; payload: IssuePayload }
  | { id: string; deviceId: string; madeAt: string; type: "rental.return"; payload: ReturnPayload }
  | { id: string; deviceId: string; madeAt: string; type: "rental.settle"; payload: { rentalId: string; settledAt: string } }
  | { id: string; deviceId: string; madeAt: string; type: "customer.save"; payload: CustomerIn }
  | { id: string; deviceId: string; madeAt: string; type: "sale.create"; payload: SalePayload };
export type Issue = { opId: string; type: Op["type"]; status: "warning" | "rejected"; message: string; label: string; at: string };

type Tables = {
  categories: Category[];
  sets: CSet[];
  parts: Part[];
  items: Item[];
  customers: Customer[];
  rentals: Rental[];
  discounts: Discount[];
  rules: PointRule[];
  tiers: Tier[];
  branches: { id: string; name: string; hasPos: boolean }[];
  products: Product[];
  sales: Sale[];
};

export type View = Tables & {
  ready: boolean;
  online: boolean;
  syncing: boolean;
  signedOut: boolean;
  lastSync: string | null;
  pending: number;
  issues: Issue[];
  branchId: string | null;
  deviceId: string;
  // lookups
  itemById: Map<string, Item>;
  itemByCode: Map<string, Item>;
  partById: Map<string, Part>;
  setById: Map<string, CSet>;
  catById: Map<string, Category>;
  customerById: Map<string, Customer>;
  customerByNic: Map<string, Customer>;
  rentalById: Map<string, Rental>;
  rentalByCode: Map<string, Rental>;
  productById: Map<string, Product>;
  productByCode: Map<string, Product>;
  saleById: Map<string, Sale>;
};

const EMPTY: Tables = { categories: [], sets: [], parts: [], items: [], customers: [], rentals: [], discounts: [], rules: [], tiers: [], branches: [], products: [], sales: [] };

// ---------------------------------------------------------------- tiny IndexedDB helper
const DB = "dayan-pos";
function idb(): Promise<IDBDatabase> {
  return new Promise((res, rej) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => {
      r.result.createObjectStore("kv");
    };
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}
async function kvGet<T>(key: string): Promise<T | undefined> {
  const d = await idb();
  return new Promise((res, rej) => {
    const q = d.transaction("kv").objectStore("kv").get(key);
    q.onsuccess = () => res(q.result as T | undefined);
    q.onerror = () => rej(q.error);
  });
}
async function kvSet(entries: Record<string, unknown>) {
  const d = await idb();
  return new Promise<void>((res, rej) => {
    const t = d.transaction("kv", "readwrite");
    for (const [k, v] of Object.entries(entries)) t.objectStore("kv").put(v, k);
    t.oncomplete = () => res();
    t.onerror = () => rej(t.error);
  });
}

// ---------------------------------------------------------------- state
let server: Tables = EMPTY;
let outbox: Op[] = [];
let issues: Issue[] = [];
let cursor: string | null = null;
let deviceId = "";
let branchId: string | null = null;
let userKey = "";
const status = { ready: false, online: true, syncing: false, signedOut: false, lastSync: null as string | null };
let view: View = build();
const subs = new Set<() => void>();

export function subscribe(fn: () => void) {
  subs.add(fn);
  return () => subs.delete(fn);
}
export const getView = () => view;
const EMPTY_VIEW = build();
export const getServerView = () => EMPTY_VIEW;

function emit() {
  view = build();
  subs.forEach((f) => f());
}

// ---------------------------------------------------------------- view = server + pending outbox
function build(): View {
  const t: Tables = {
    ...server,
    items: server.items.map((i) => ({ ...i })),
    customers: [...server.customers],
    rentals: server.rentals.map((r) => ({ ...r, items: r.items.map((l) => ({ ...l })) })),
    products: (server.products ?? []).map((x) => ({ ...x })),
    sales: [...(server.sales ?? [])],
  };
  const productById = new Map(t.products.map((x) => [x.id, x]));
  const saleIds = new Set(t.sales.map((x) => x.id));
  const itemById = new Map(t.items.map((i) => [i.id, i]));
  const customerByNic = new Map(t.customers.map((c) => [c.nic, c]));
  const rentalById = new Map(t.rentals.map((r) => [r.id, r]));
  const partValue = (itemId: string) => {
    const it = itemById.get(itemId);
    const p = it && t.parts.find((x) => x.id === it.partId);
    return (p?.valueCents || it?.costCents || 0) as number;
  };

  const upsertCustomer = (c: CustomerIn) => {
    const nic = normNic(c.nic);
    const cur = customerByNic.get(nic);
    if (cur) {
      Object.assign(cur, { name: c.name, phone: c.phone ?? cur.phone, fbFollower: c.fbFollower ?? cur.fbFollower, notes: c.notes === undefined ? cur.notes : c.notes });
      return cur;
    }
    const n: Customer = { id: `local:${nic}`, nic, name: c.name, phone: c.phone ?? null, fbFollower: !!c.fbFollower, notes: c.notes ?? null, local: true };
    t.customers.push(n);
    customerByNic.set(nic, n);
    return n;
  };

  for (const op of outbox) {
    if (op.type === "customer.save") upsertCustomer(op.payload);
    if (op.type === "rental.issue") {
      const p = op.payload;
      if (rentalById.has(p.id)) continue;
      const c = upsertCustomer(p.customer);
      const disc = Math.min(p.rentCents, p.discounts.reduce((a, d) => a + d.amountCents, 0));
      const r: Rental = {
        id: p.id, billCode: billCodeFor(p.id), customerId: c.id, branchId: p.branchId, event: p.event ?? null, outDate: p.outDate, days: p.days, dueDate: p.dueDate,
        rentCents: p.rentCents, discountCents: disc, netRentCents: p.rentCents - disc, depositCents: p.depositCents, discounts: p.discounts, method: p.method,
        status: "open", settlement: null, settledAt: null, syncIssue: null, issuedAt: p.issuedAt, createdBy: null, pending: true,
        items: p.itemIds.map((itemId) => ({ itemId, returnedAt: null, missing: false, damageCents: 0, damageNote: null })),
      };
      t.rentals.push(r);
      rentalById.set(r.id, r);
      p.itemIds.forEach((id) => {
        const it = itemById.get(id);
        if (it) it.status = "rented";
      });
    }
    if (op.type === "sale.create") {
      const p = op.payload;
      if (saleIds.has(p.id)) continue;
      const subtotalCents = p.lines.reduce((a, l) => a + l.qty * l.unitCents, 0);
      const discountCents = Math.min(subtotalCents, p.discountCents);
      t.sales.push({
        id: p.id, code: saleCodeFor(p.id), branchId: p.branchId, buyerName: p.buyerName ?? null, buyerPhone: p.buyerPhone ?? null, subtotalCents, discountCents,
        totalCents: subtotalCents - discountCents, method: p.method, note: p.note ?? null, soldAt: p.soldAt, createdBy: null, syncIssue: null, voidedAt: null, voidReason: null, lines: p.lines, pending: true,
      });
      saleIds.add(p.id);
      for (const l of p.lines) {
        if (l.kind === "piece") {
          const it = itemById.get(l.itemId);
          if (it && (it.status === "in_stock" || it.status === "damaged")) it.status = "sold";
        }
        if (l.kind === "product") {
          const pr = productById.get(l.productId);
          if (pr) pr.stockQty -= l.qty;
        }
      }
    }
    if (op.type === "rental.return") {
      const r = rentalById.get(op.payload.rentalId);
      if (!r) continue;
      r.pending = true;
      for (const x of op.payload.items) {
        const l = r.items.find((l) => l.itemId === x.itemId);
        if (!l || l.returnedAt) continue;
        Object.assign(l, { returnedAt: op.payload.returnedAt, damageCents: x.damageCents, damageNote: x.damageNote ?? null });
        const it = itemById.get(x.itemId);
        if (it && it.status === "rented") it.status = x.needsRepair ? "damaged" : "in_stock";
      }
      if (r.items.every((l) => l.returnedAt || l.missing)) r.status = "returned";
    }
    if (op.type === "rental.settle") {
      const r = rentalById.get(op.payload.rentalId);
      if (!r || r.status === "settled") continue;
      const s = settlementFor({ depositCents: r.depositCents, items: r.items, valueOf: partValue });
      r.settlement = s;
      r.status = "settled";
      r.settledAt = op.payload.settledAt;
      r.pending = true;
      s.missingItemIds.forEach((id) => {
        const l = r.items.find((x) => x.itemId === id);
        if (l) l.missing = true;
        const it = itemById.get(id);
        if (it && it.status === "rented") it.status = "lost";
      });
    }
  }

  return {
    ...t,
    ...status,
    pending: outbox.length,
    issues,
    branchId,
    deviceId,
    itemById,
    itemByCode: new Map(t.items.map((i) => [i.code.toUpperCase(), i])),
    partById: new Map(t.parts.map((p) => [p.id, p])),
    setById: new Map(t.sets.map((s) => [s.id, s])),
    catById: new Map(t.categories.map((c) => [c.id, c])),
    customerById: new Map(t.customers.map((c) => [c.id, c])),
    customerByNic,
    rentalById,
    rentalByCode: new Map(t.rentals.map((r) => [r.billCode, r])),
    productById,
    productByCode: new Map(t.products.map((x) => [x.code.toUpperCase(), x])),
    saleById: new Map(t.sales.map((x) => [x.id, x])),
  };
}

// ---------------------------------------------------------------- persistence
let saveTimer: ReturnType<typeof setTimeout> | null = null;
function persist(now = false) {
  const write = () => kvSet({ [`${userKey}:server`]: server, [`${userKey}:outbox`]: outbox, [`${userKey}:issues`]: issues, [`${userKey}:cursor`]: cursor, [`${userKey}:branch`]: branchId }).catch(() => {});
  if (saveTimer) clearTimeout(saveTimer);
  if (now) return write();
  saveTimer = setTimeout(write, 300);
}

// ---------------------------------------------------------------- merge pulls
function mergeById<T extends { id: string }>(cur: T[], incoming: T[]): T[] {
  if (!incoming.length) return cur;
  const m = new Map(cur.map((x) => [x.id, x]));
  incoming.forEach((x) => m.set(x.id, x));
  return [...m.values()];
}
const iso = (v: unknown) => (v instanceof Date ? v.toISOString() : (v as string | null));

function applyPull(p: PullResult) {
  const rentals = p.rentals.map((r) => ({ ...r, issuedAt: iso(r.issuedAt)!, settledAt: iso(r.settledAt), discounts: r.discounts ?? [], settlement: r.settlement ?? null })) as unknown as Rental[];
  const base = p.full ? EMPTY : server;
  const keep = <T extends { id: string }>(rows: T[], live: string[] | undefined) => (live ? rows.filter((r) => live.includes(r.id)) : rows);
  server = {
    categories: keep(mergeById(base.categories, p.categories), p.live?.categories),
    sets: keep(mergeById(base.sets, p.sets), p.live?.sets),
    parts: keep(mergeById(base.parts, p.parts), p.live?.parts),
    items: mergeById(base.items, p.items as unknown as Item[]),
    customers: mergeById(base.customers, p.customers as unknown as Customer[]),
    rentals: mergeById(base.rentals, rentals),
    discounts: p.loyalty.discounts as unknown as Discount[],
    rules: p.loyalty.rules as unknown as PointRule[],
    tiers: p.loyalty.tiers as unknown as Tier[],
    branches: p.branches,
    products: mergeById(base.products ?? [], p.products as unknown as Product[]),
    // Keep 60 days of sales on the device
    sales: mergeById(base.sales ?? [], p.sales as unknown as Sale[]).filter((x) => Date.parse(x.soldAt) > Date.now() - 60 * 864e5),
  };
  cursor = p.serverTime;
  status.lastSync = new Date().toISOString();
}

// ---------------------------------------------------------------- sync
let flushing: Promise<void> | null = null;

async function api(path: string, init?: RequestInit) {
  const r = await fetch(path, { ...init, credentials: "same-origin", headers: { "content-type": "application/json", ...(init?.headers ?? {}) } });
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
  if (op.type === "rental.issue") return `Bill ${billCodeFor(op.payload.id)} for ${op.payload.customer.name}`;
  if (op.type === "rental.return") return `Return on bill ${server.rentals.find((r) => r.id === op.payload.rentalId)?.billCode ?? ""}`;
  if (op.type === "rental.settle") return `Settlement of bill ${server.rentals.find((r) => r.id === op.payload.rentalId)?.billCode ?? ""}`;
  if (op.type === "sale.create") return `Sale ${saleCodeFor(op.payload.id)}`;
  return `Customer ${op.payload.name}`;
}

/** Send the outbox, then pull changes. Safe to call any time; calls are merged. */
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
        const batch = outbox.slice(0, 50);
        const { results } = (await api("/api/pos/push", { method: "POST", body: JSON.stringify({ ops: batch }) })) as { results: { id: string; status: string; message?: string }[] };
        for (const res of results) {
          const op = batch.find((o) => o.id === res.id);
          if (op && res.status !== "applied") {
            issues = [{ opId: op.id, type: op.type, status: res.status as Issue["status"], message: res.message ?? "", label: labelFor(op), at: new Date().toISOString() }, ...issues].slice(0, 50);
          }
        }
        const doneIds = new Set(results.map((r) => r.id));
        outbox = outbox.filter((o) => !doneIds.has(o.id));
        persist(true);
        if (!results.length) break;
      }
      applyPull((await api(`/api/pos/pull${cursor ? `?since=${encodeURIComponent(cursor)}` : ""}`)) as PullResult);
      status.online = true;
      persist();
    } catch (e) {
      if ((e as Error).message !== "signed-out") status.online = false;
    } finally {
      status.syncing = false;
      emit();
      flushing = null;
      // A change made while this sync was pulling missed the push; send it now rather than at the next timer
      if (status.online && !status.signedOut && outbox.some((o) => !seen.has(o.id))) setTimeout(() => void sync(), 0);
    }
  })();
  return flushing;
}

// ---------------------------------------------------------------- start
let started = false;
export async function start(opts: { userId: string; branchIds: string[] }) {
  if (started) return;
  started = true;
  userKey = `u:${opts.userId}`;
  deviceId = localStorage.getItem("dk-device") || crypto.randomUUID();
  localStorage.setItem("dk-device", deviceId);
  try {
    server = (await kvGet<Tables>(`${userKey}:server`)) ?? EMPTY;
    outbox = (await kvGet<Op[]>(`${userKey}:outbox`)) ?? [];
    issues = (await kvGet<Issue[]>(`${userKey}:issues`)) ?? [];
    cursor = (await kvGet<string>(`${userKey}:cursor`)) ?? null;
    branchId = (await kvGet<string>(`${userKey}:branch`)) ?? null;
  } catch {
    /* private mode etc.: works in memory only */
  }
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

  // Live updates from other devices
  if ("EventSource" in window) {
    const es = new EventSource("/api/pos/live");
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

export function dismissIssue(opId: string) {
  issues = issues.filter((i) => i.opId !== opId);
  persist(true);
  emit();
}

// ---------------------------------------------------------------- actions (all work offline)
function push(op: Omit<Op, "id" | "deviceId" | "madeAt">) {
  outbox = [...outbox, { ...op, id: crypto.randomUUID(), deviceId, madeAt: new Date().toISOString() } as Op];
  persist(true);
  emit();
  sync();
}

export function issueRental(p: Omit<IssuePayload, "id" | "issuedAt" | "branchId">): Rental {
  const id = crypto.randomUUID();
  push({ type: "rental.issue", payload: { ...p, id, branchId, issuedAt: new Date().toISOString(), customer: { ...p.customer, nic: normNic(p.customer.nic) } } });
  return view.rentalById.get(id)!;
}
export function returnItems(rentalId: string, items: ReturnPayload["items"]) {
  push({ type: "rental.return", payload: { rentalId, returnedAt: new Date().toISOString(), items } });
}
export function settleRental(rentalId: string) {
  push({ type: "rental.settle", payload: { rentalId, settledAt: new Date().toISOString() } });
}
export function makeSale(p: Omit<SalePayload, "id" | "soldAt" | "branchId">): Sale {
  const id = crypto.randomUUID();
  push({ type: "sale.create", payload: { ...p, id, branchId, soldAt: new Date().toISOString() } });
  return view.saleById.get(id)!;
}
export function saveCustomer(c: CustomerIn) {
  push({ type: "customer.save", payload: { ...c, nic: normNic(c.nic) } });
}

export const today = () => todayLK();
