/**
 * Fills an empty database with realistic demo data, so every screen of the POS,
 * the Class dashboard and the Admin panel has something to show.
 *
 *   npm run seed-demo
 *
 * Creates:
 *   - 2 branches, and 3 demo sign-ins (POS counter, class front desk, branch manager)
 *   - costume categories, sets, pieces and ~160 QR-coded items
 *   - ~45 customers and ~60 bills over the last 2 months (returned, open and late)
 *   - teachers, classes on every day of the week, ~55 students, attendance and fees
 *   - expenses and teacher payments, so the Admin reports have money in and out
 *   - sale products, counter sales and made-to-order jobs (to rent and to sell)
 *
 * Bills, returns, attendance and fees go through the same code the devices use
 * when they sync, so income, audit trail and loyalty points are all real.
 *
 * Run again on a seeded demo database it also adds the demo costume photos, and the
 * sales and made-to-order demo, if missing.
 *
 * Safety: it adds no data if the database already has costumes, bills or students
 * (it is for a demo database, never for the studio's live data). Run again on a
 * seeded demo database, it only resets the demo sign-ins' password.
 * Demo students have SMS switched off, so no message is ever sent to anyone.
 *
 * The demo password is printed at the end. Set DEMO_PASSWORD to choose it.
 */
import { randomBytes, randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import bcrypt from "bcryptjs";
import { eq, inArray, sql } from "drizzle-orm";
import { db, schema } from "../src/db";
import type { SessionUser } from "../src/lib/auth";
import { applyOps as classOps } from "../src/lib/classes/server";
import { DEFAULT_ROLES, systemsFor } from "../src/lib/permissions";
import { applyOps as posOps, ensurePosDefaults } from "../src/lib/pos/server";
import { addDays, todayLK } from "../src/lib/pos/rules";
import { recordIncome } from "../src/lib/ledger";
import { orderCodeFor } from "../src/lib/pos/orders";

// ---------------------------------------------------------------- helpers
let seed = 20261213;
const rnd = () => {
  // Small fixed-seed generator so every run makes the same demo
  seed = (seed * 1103515245 + 12345) & 0x7fffffff;
  return seed / 0x7fffffff;
};
const pick = <T>(a: T[]) => a[Math.floor(rnd() * a.length)];
const int = (min: number, max: number) => min + Math.floor(rnd() * (max - min + 1));
const rs = (n: number) => Math.round(n * 100); // rupees → cents
const today = todayLK();
const nowMs = Date.now();
/** A time on a Sri Lanka date, never in the future. */
function at(date: string, hhmm: string) {
  const d = new Date(`${date}T${hhmm}:00+05:30`);
  return new Date(Math.min(d.getTime(), nowMs - 60_000)).toISOString();
}
const weekday = (d: string) => new Date(`${d}T00:00:00Z`).getUTCDay();
const month = (d: string) => d.slice(0, 7);
const DEVICE = "demo-seed";
const op = <T extends object>(type: string, payload: T, madeAt: string) => ({ id: randomUUID(), deviceId: DEVICE, madeAt, type, payload });

async function check(label: string, results: { status: string; message?: string }[]) {
  const bad = results.filter((r) => r.status === "rejected");
  if (bad.length) throw new Error(`${label}: ${bad.length} rejected — ${bad[0].message}`);
}

// ---------------------------------------------------------------- data
const FIRST = ["Nimali", "Sachini", "Kavindi", "Tharushi", "Dinithi", "Hiruni", "Sanduni", "Ishara", "Chathuri", "Nethmi", "Yasara", "Methmi", "Pabasara", "Senuri", "Oshadi", "Ravindu", "Kaveesha", "Thisara", "Dulani", "Imesha", "Amaya", "Sithumi", "Hasini", "Minuri", "Vihangi", "Anjali", "Chamodi", "Bhagya", "Nadeeka", "Ruvini"];
const LAST = ["Perera", "Fernando", "Silva", "Jayasinghe", "Wijesinghe", "Bandara", "Rathnayake", "Gunawardena", "Dissanayake", "Herath", "Karunaratne", "Wickramasinghe", "Senanayake", "Abeysekara", "Weerasinghe", "Samarasinghe", "Ekanayake", "Liyanage"];
const SCHOOLS = ["Visakha Vidyalaya", "Devi Balika Vidyalaya", "Musaeus College", "Sirimavo Balika", "Mahamaya Girls' College", "Gothami Balika", "Sujatha Vidyalaya", "Anula Vidyalaya"];
const EVENTS = ["School concert", "Annual prize giving", "Wedding — Jayasinghe family", "Vesak dansala show", "Poson stage drama", "Inter-school dance competition", "Kandy perahera practice", "Hotel cultural show", "Sinhala & Tamil New Year festival", "Graduation ceremony"];
const person = () => `${pick(FIRST)} ${pick(LAST)}`;
const phone = () => `07${pick(["0", "1", "2", "5", "6", "7", "8"])}${String(int(0, 9999999)).padStart(7, "0")}`;
const nic = (i: number) => (i % 2 ? `${int(70, 99)}${String(int(1000000, 9999999))}V` : `${int(1975, 2004)}${String(int(10000000, 99999999))}`);

const COSTUMES = [
  {
    cat: { name: "Kandyan Female Costume", code: "KAN" },
    sets: [
      { name: "SET A — Red & gold", code: "A", stock: 8, parts: [["Blouse", "BLS", 2500, 450], ["Osariya skirt", "SKT", 3500, 600], ["Headdress", "HEAD", 6000, 750], ["Waist belt", "BELT", 2000, 300]] },
      { name: "SET B — Royal blue", code: "B", stock: 6, parts: [["Blouse", "BLS", 2800, 500], ["Osariya skirt", "SKT", 3800, 650], ["Headdress", "HEAD", 6500, 800], ["Waist belt", "BELT", 2200, 300]] },
    ],
  },
  {
    cat: { name: "Low Country Male Costume", code: "LOW" },
    sets: [{ name: "SET A — White & red", code: "A", stock: 6, parts: [["Jacket", "JKT", 4000, 600], ["Hette sarong", "SRG", 3000, 450], ["Headgear", "HEAD", 5000, 650]] }],
  },
  {
    cat: { name: "Sabaragamuwa Costume", code: "SAB" },
    sets: [{ name: "SET A — Green", code: "A", stock: 5, parts: [["Top", "TOP", 3000, 450], ["Skirt", "SKT", 3200, 500], ["Headpiece", "HEAD", 4500, 600]] }],
  },
] as const;
const JEWELLERY = [["Necklace (Mala)", "NECK", 3500, 400, 20], ["Earrings", "EAR", 1500, 200, 20], ["Bangles (pair)", "BNG", 2000, 250, 20], ["Nalal patiya", "NAL", 2500, 300, 12]] as const;

const DEMO_PHONES = ["0770000000", "0770000001", "0770000002", "0770000003"];
function demoPassword() {
  const p = (process.env.DEMO_PASSWORD ?? "").trim() || `Demo-${randomBytes(4).toString("hex")}`;
  if (p.length < 8) throw new Error("DEMO_PASSWORD must be at least 8 characters");
  return p;
}

/** Demo photos (scripts/demo-photos) for sets that have none: "<category code>-<set code>" -> file. */
const PHOTOS: Record<string, { file: string; width: number; height: number }> = {
  "KAN-A": { file: "kandyan-a.jpg", width: 474, height: 748 },
  "KAN-B": { file: "kandyan-b.jpg", width: 473, height: 748 },
  "SAB-A": { file: "sabaragamuwa-a.jpg", width: 473, height: 748 },
};
async function attachPhotos(userId: string | null) {
  const rows = await db
    .select({ id: schema.costumeSets.id, set: schema.costumeSets.code, cat: schema.costumeCategories.code, photoId: schema.costumeSets.photoId })
    .from(schema.costumeSets)
    .innerJoin(schema.costumeCategories, eq(schema.costumeSets.categoryId, schema.costumeCategories.id));
  let n = 0;
  for (const r of rows) {
    const ph = PHOTOS[`${r.cat}-${r.set}`];
    if (!ph || r.photoId) continue;
    const bytes = readFileSync(join(__dirname, "demo-photos", ph.file));
    const [m] = await db.insert(schema.media).values({ mime: "image/jpeg", bytes, width: ph.width, height: ph.height, createdBy: userId }).returning({ id: schema.media.id });
    await db.update(schema.costumeSets).set({ photoId: m.id, updatedAt: new Date() }).where(eq(schema.costumeSets.id, r.id));
    n++;
  }
  return n;
}

// ---------------------------------------------------------------- main

/** Sale products, some counter sales and made-to-order jobs. Runs once (skips if products exist). */
async function addShopDemo(actor: SessionUser, branchId: string | null) {
  const [{ n }] = (await db.execute<{ n: number }>(sql`select count(*)::int as n from products`)).rows;
  if (n > 0) return false;
  const PRODUCTS = [
    ["BELL01", "Ankle bells (pair)", 1500, 900, 24],
    ["FLWR01", "Jasmine hair flowers", 450, 200, 40],
    ["MKUP01", "Stage make-up kit", 3800, 2600, 8],
    ["PINS01", "Saree pins (box)", 250, 120, 60],
    ["DUPT01", "Dupatta — gold border", 2200, 1400, 2],
  ] as const;
  const prods = await db
    .insert(schema.products)
    .values(PRODUCTS.map(([code, name, price, cost, qty]) => ({ code, name, priceCents: rs(price), costCents: rs(cost), stockQty: qty, lowAt: 3 })))
    .returning();
  await db.insert(schema.productMoves).values(prods.map((p) => ({ productId: p.id, type: "stock_in" as const, qty: p.stockQty, userId: actor.id, note: "Opening stock" })));

  // Counter sales over the last 3 weeks (through the same code the devices use)
  const sales: ReturnType<typeof op>[] = [];
  for (let daysAgo = 20; daysAgo >= 0; daysAgo--) {
    if (rnd() < 0.45) continue;
    const day = addDays(today, -daysAgo);
    const lines = Array.from({ length: int(1, 3) }, () => pick(prods)).filter((p, i, a) => a.indexOf(p) === i);
    const soldAt = at(day, `${String(int(9, 17)).padStart(2, "0")}:${pick(["10", "25", "40", "55"])}`);
    sales.push(op("sale.create", {
      id: randomUUID(), branchId, buyerName: rnd() < 0.5 ? person() : null, buyerPhone: null,
      lines: lines.map((p) => ({ kind: "product", productId: p.id, description: p.name, qty: int(1, 3), unitCents: p.priceCents })),
      discountCents: 0, method: pick(["cash", "cash", "card"]), note: null, soldAt,
    }, soldAt));
  }
  await check("Sales", await posOps(actor, sales));

  // Made-to-order jobs: one in each step
  const JOBS = [
    { kind: "sell", status: "making", lines: [["Pooja dress, size S, white & gold", 2, 4500]], ready: 5, paid: [["advance", 4000]] },
    { kind: "rent", status: "ordered", lines: [["Kandyan ves set for groom, size L", 1, 9000]], ready: 9, ret: 14, deposit: 15000, paid: [["advance", 3000]] },
    { kind: "sell", status: "ready", lines: [["Low country masks (set of 3)", 1, 7500], ["Painted drum strap", 1, 1800]], ready: -1, paid: [["advance", 5000]] },
    { kind: "rent", status: "delivered", lines: [["Sabaragamuwa costumes, size M", 4, 2500]], ready: -4, ret: 2, deposit: 20000, paid: [["advance", 4000], ["balance", 6000], ["deposit", 20000]] },
    { kind: "sell", status: "closed", lines: [["Kandyan headdress, custom fit", 1, 12000]], ready: -10, paid: [["advance", 6000], ["balance", 6000]] },
  ] as const;
  for (const j of JOBS) {
    const id = randomUUID();
    const code = orderCodeFor(id);
    const lines = j.lines.map(([description, qty, price]) => ({ description, qty, unitCents: rs(price) }));
    const total = lines.reduce((a, l) => a + l.qty * l.unitCents, 0);
    const created = new Date(at(addDays(today, Math.min(j.ready, 0) - 7), "11:00"));
    const buyer = person();
    await db.insert(schema.orders).values({
      id, code, branchId, kind: j.kind, status: j.status, buyerName: buyer, buyerPhone: `+94${phone().slice(1)}`, buyerNic: j.kind === "rent" ? nic(2) : null,
      lines, totalCents: total, depositCents: "deposit" in j ? rs(j.deposit) : 0, readyBy: addDays(today, j.ready), returnBy: "ret" in j ? addDays(today, j.ret) : null,
      note: "Measurements taken at the counter", createdBy: actor.id, createdAt: created, updatedAt: created,
      deliveredAt: j.status === "delivered" || j.status === "closed" ? new Date(at(addDays(today, j.ready), "15:00")) : null,
      closedAt: j.status === "closed" ? new Date(at(addDays(today, j.ready), "15:00")) : null,
    });
    for (const [kind, amount] of j.paid) {
      const [p] = await db.insert(schema.orderPayments).values({ orderId: id, kind, amountCents: rs(amount), method: "cash", userId: actor.id, at: created }).returning();
      if (kind !== "deposit") {
        await recordIncome(db, { entryDate: todayLK(created), branchId, source: "pos_order", description: `${kind === "advance" ? "Advance" : "Balance"} · order ${code} · ${buyer}`, amountCents: rs(amount), method: "cash", refType: "order_payment", refId: p.id, createdBy: actor.id });
      }
    }
  }
  return true;
}

async function main() {
  if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is not set");
  const [{ n: billCount }] = (await db.execute<{ n: number }>(sql`select count(*)::int as n from rentals`)).rows;
  const [{ n: kids }] = (await db.execute<{ n: number }>(sql`select count(*)::int as n from students`)).rows;
  const [{ n: cats }] = (await db.execute<{ n: number }>(sql`select count(*)::int as n from costume_categories`)).rows;
  if (billCount > 0 || kids > 0 || cats > 0) {
    // Already seeded: only give the demo sign-ins a new password (nothing else changes)
    const demo = await db.select().from(schema.users).where(inArray(schema.users.phone, DEMO_PHONES));
    if (demo.length) {
      const password = demoPassword();
      const hash = await bcrypt.hash(password, 12);
      await db.update(schema.users).set({ passwordHash: hash, active: true, mustChangePassword: false, updatedAt: new Date() }).where(inArray(schema.users.phone, DEMO_PHONES));
      await db.delete(schema.loginAttempts).where(inArray(schema.loginAttempts.phone, DEMO_PHONES));
      await db.delete(schema.sessions).where(inArray(schema.sessions.userId, demo.map((u) => u.id)));
      const added = await attachPhotos(demo.find((u) => u.phone === "0770000000")?.id ?? null);
      if (added) console.log(`✓ added ${added} costume photo${added > 1 ? "s" : ""}`);
      const owner = demo.find((u) => u.phone === "0770000000") ?? demo[0];
      const superRole = (await db.query.roles.findFirst({ where: eq(schema.roles.isSuperAdmin, true) }))!;
      const firstPos = await db.query.branches.findFirst({ where: eq(schema.branches.hasPos, true) });
      const shopActor: SessionUser = { id: owner.id, name: owner.name, phone: owner.phone, roleId: superRole.id, roleName: superRole.name, isSuperAdmin: true, permissions: superRole.permissions, systems: systemsFor(superRole.permissions), branchIds: [], mustChangePassword: false };
      if (await addShopDemo(shopActor, firstPos?.id ?? null)) console.log("✓ added sale products, sales and made-to-order jobs");
      console.log(`
Demo data is already in this database, so only the demo sign-ins were reset.
New password for all of them: ${password}
${demo.map((u) => `  ${u.phone}  ${u.name}`).sort().join("\n")}
`);
      return;
    }
    throw new Error("This database already has costumes, bills or students. The demo seed only runs on an empty database, so real data is never mixed with demo data.");
  }

  // ---- roles
  for (const r of DEFAULT_ROLES) {
    if (!(await db.query.roles.findFirst({ where: eq(schema.roles.name, r.name) }))) {
      await db.insert(schema.roles).values({ name: r.name, description: r.description, permissions: r.permissions, isSuperAdmin: !!r.isSuperAdmin });
    }
  }
  const role = async (name: string) => (await db.query.roles.findFirst({ where: eq(schema.roles.name, name) }))!;
  const superRole = (await db.query.roles.findFirst({ where: eq(schema.roles.isSuperAdmin, true) }))!;
  await ensurePosDefaults();

  // ---- branches
  const branchRow = async (name: string, address: string, hasPos: boolean) => {
    const found = await db.query.branches.findFirst({ where: eq(schema.branches.name, name) });
    if (found) {
      await db.update(schema.branches).set({ hasPos: found.hasPos || hasPos, hasClasses: true }).where(eq(schema.branches.id, found.id));
      return found.id;
    }
    const [b] = await db.insert(schema.branches).values({ name, address, phone: "0112345678", hasPos, hasClasses: true }).returning({ id: schema.branches.id });
    return b.id;
  };
  const colombo = await branchRow("Colombo — Main studio", "No. 25, Galle Road, Colombo 06", true);
  const kandy = await branchRow("Kandy branch", "No. 8, Peradeniya Road, Kandy", false);

  // ---- demo sign-ins
  const password = demoPassword();
  const hash = await bcrypt.hash(password, 12);
  const LOGINS = [
    { name: "Studio Owner (demo)", phone: "0770000000", role: superRole.name, branches: [] as string[], use: "Everything: POS, classes and Admin panel" },
    { name: "Counter — Colombo", phone: "0770000001", role: "Front desk — POS", branches: [colombo], use: "Costume POS only" },
    { name: "Class desk — Colombo", phone: "0770000002", role: "Front desk — Classes", branches: [colombo], use: "Class dashboard (portal, attendance, students)" },
    { name: "Branch manager", phone: "0770000003", role: "Branch manager", branches: [colombo, kandy], use: "POS + Class dashboard + income/expenses" },
  ];
  for (const l of LOGINS) {
    const r = await role(l.role);
    const existing = await db.query.users.findFirst({ where: eq(schema.users.phone, l.phone) });
    const [u] = existing
      ? await db.update(schema.users).set({ name: l.name, roleId: r.id, passwordHash: hash, active: true, mustChangePassword: false }).where(eq(schema.users.id, existing.id)).returning()
      : await db.insert(schema.users).values({ name: l.name, phone: l.phone, roleId: r.id, passwordHash: hash, mustChangePassword: false }).returning();
    await db.delete(schema.userBranches).where(eq(schema.userBranches.userId, u.id));
    if (l.branches.length) await db.insert(schema.userBranches).values(l.branches.map((branchId) => ({ userId: u.id, branchId })));
  }
  const owner = (await db.query.users.findFirst({ where: eq(schema.users.phone, "0770000000") }))!;
  const actor: SessionUser = {
    id: owner.id, name: owner.name, phone: owner.phone, roleId: superRole.id, roleName: superRole.name, isSuperAdmin: true,
    permissions: superRole.permissions, systems: systemsFor(superRole.permissions), branchIds: [], mustChangePassword: false,
  };
  console.log("✓ branches and sign-ins");

  // ---- costumes and stock
  type Part = { id: string; name: string; rentCents: number; valueCents: number };
  const setParts: { label: string; parts: Part[]; items: Map<string, string[]> }[] = [];
  const jewelleryParts: Part[] = [];
  const freeItems = new Map<string, string[]>(); // partId -> item ids on the shelf
  const [batch] = await db.insert(schema.stockBatches).values({ ref: "OPENING-STOCK", supplier: "Studio workshop", note: "Demo opening stock", branchId: colombo, createdBy: owner.id }).returning();
  let batchTotal = 0;
  const stockIn = async (part: Part, prefix: string, qty: number) => {
    const cost = Math.round(part.valueCents * 0.7);
    const rows = Array.from({ length: qty }, (_, i) => ({ code: `${prefix}-${String(i + 1).padStart(3, "0")}`, partId: part.id, branchId: colombo, batchId: batch.id, costCents: cost }));
    const ins = await db.insert(schema.costumeItems).values(rows).returning({ id: schema.costumeItems.id });
    await db.insert(schema.itemMovements).values(ins.map((it) => ({ itemId: it.id, type: "stock_in" as const, batchId: batch.id, userId: owner.id, at: new Date(`${addDays(today, -75)}T09:00:00+05:30`) })));
    await db.update(schema.costumeParts).set({ lastNo: qty }).where(eq(schema.costumeParts.id, part.id));
    batchTotal += cost * qty;
    freeItems.set(part.id, ins.map((i) => i.id));
  };
  for (const c of COSTUMES) {
    const [cat] = await db.insert(schema.costumeCategories).values({ name: c.cat.name, code: c.cat.code }).returning();
    for (const s of c.sets) {
      const [set] = await db.insert(schema.costumeSets).values({ categoryId: cat.id, name: s.name, code: s.code }).returning();
      const parts: Part[] = [];
      for (const [name, code, value, rent] of s.parts) {
        const [p] = await db.insert(schema.costumeParts).values({ setId: set.id, name, code, kind: "costume", valueCents: rs(value), rentPerDayCents: rs(rent) }).returning();
        const part = { id: p.id, name, rentCents: rs(rent), valueCents: rs(value) };
        await stockIn(part, `${c.cat.code}-${s.code}-${code}`, s.stock);
        parts.push(part);
      }
      setParts.push({ label: `${c.cat.name} ${s.name}`, parts, items: new Map() });
    }
  }
  for (const [name, code, value, rent, qty] of JEWELLERY) {
    const [p] = await db.insert(schema.costumeParts).values({ setId: null, name, code, kind: "jewellery", valueCents: rs(value), rentPerDayCents: rs(rent) }).returning();
    const part = { id: p.id, name, rentCents: rs(rent), valueCents: rs(value) };
    await stockIn(part, `JW-${code}`, qty);
    jewelleryParts.push(part);
  }
  await db.update(schema.stockBatches).set({ totalCents: batchTotal }).where(eq(schema.stockBatches.id, batch.id));
  await attachPhotos(owner.id);
  console.log("✓ costumes, photos and stock");

  // ---- customers and bills (oldest first, returning pieces before they are needed again)
  const customers = Array.from({ length: 45 }, (_, i) => ({ nic: nic(i), name: person(), phone: phone(), fbFollower: rnd() < 0.4 }));
  type Bill = { id: string; items: { itemId: string; partId: string }[]; out: string; due: string; returnOn: string | null; settled: boolean };
  const bills: Bill[] = [];
  const posQueue: ReturnType<typeof op>[] = [];
  const giveBack = async (upTo: string) => {
    for (const b of bills) {
      if (!b.returnOn || b.returnOn > upTo || b.items.length === 0 || (b as { back?: boolean }).back) continue;
      (b as { back?: boolean }).back = true;
      const damaged = rnd() < 0.15;
      posQueue.push(op("rental.return", {
        rentalId: b.id,
        returnedAt: at(b.returnOn, "17:30"),
        items: b.items.map((it, i) => ({ itemId: it.itemId, damageCents: damaged && i === 0 ? rs(pick([500, 750, 1000, 1500])) : 0, damageNote: damaged && i === 0 ? pick(["Torn hem", "Missing beads", "Stain on fabric"]) : null })),
      }, at(b.returnOn, "17:30")));
      if (b.settled) posQueue.push(op("rental.settle", { rentalId: b.id, settledAt: at(b.returnOn, "17:45") }, at(b.returnOn, "17:45")));
      for (const it of b.items) freeItems.get(it.partId)!.push(it.itemId);
    }
  };
  for (let daysAgo = 60; daysAgo >= 0; daysAgo--) {
    const out = addDays(today, -daysAgo);
    await giveBack(out);
    const perDay = daysAgo === 0 ? 3 : rnd() < 0.55 ? int(1, 2) : 0;
    for (let k = 0; k < perDay; k++) {
      const set = pick(setParts);
      const dancers = int(1, 3);
      const items: Bill["items"] = [];
      for (let d = 0; d < dancers; d++) {
        const take = set.parts.map((p) => ({ p, id: freeItems.get(p.id)!.pop() }));
        if (take.some((t) => !t.id)) {
          take.forEach((t) => t.id && freeItems.get(t.p.id)!.push(t.id));
          break;
        }
        take.forEach((t) => items.push({ itemId: t.id!, partId: t.p.id }));
        for (const j of jewelleryParts.slice(0, int(1, 3))) {
          const id = freeItems.get(j.id)!.pop();
          if (id) items.push({ itemId: id, partId: j.id });
        }
      }
      if (!items.length) continue;
      const days = pick([1, 2, 2, 3, 3, 5]);
      const due = addDays(out, days);
      // Older bills came back (a few late); recent ones are still out; two old ones are late now
      const late = daysAgo > 6 && rnd() < 0.06;
      const back = daysAgo > days + 1 && !late;
      const returnOn = back ? addDays(due, rnd() < 0.15 ? int(1, 2) : 0) : null;
      const rentCents = items.reduce((a, it) => a + [...setParts.flatMap((s) => s.parts), ...jewelleryParts].find((p) => p.id === it.partId)!.rentCents, 0) * Math.min(days, 3);
      const id = randomUUID();
      const cust = pick(customers);
      bills.push({ id, items, out, due, returnOn: returnOn && returnOn <= today ? returnOn : null, settled: true });
      posQueue.push(op("rental.issue", {
        id, branchId: colombo, customer: cust, event: pick(EVENTS), outDate: out, days, dueDate: due, itemIds: items.map((i) => i.itemId),
        rentCents, discounts: [], depositCents: rs(5000) * dancers, method: pick(["cash", "cash", "cash", "bank", "card"]), issuedAt: at(out, `${String(int(9, 16)).padStart(2, "0")}:${pick(["05", "20", "35", "50"])}`),
      }, at(out, "10:00")));
    }
  }
  for (let i = 0; i < posQueue.length; i += 150) await check("POS", await posOps(actor, posQueue.slice(i, i + 150)));
  console.log(`✓ ${bills.length} costume bills`);
  await addShopDemo(actor, colombo);
  console.log("✓ sale products, sales and made-to-order jobs");

  // ---- teachers, classes and students
  const T = async (name: string, subject: string) => (await db.insert(schema.teachers).values({ name, subject, phone: phone() }).returning())[0];
  const ruwanthi = await T("Ruwanthi Perera", "Kandyan dance");
  const kasun = await T("Kasun Wijesinghe", "Low country dance");
  const nadeesha = await T("Nadeesha Fernando", "Sabaragamuwa dance");
  const dilini = await T("Dilini Rathnayake", "Kandyan dance");
  const CLASSES = [
    { branchId: colombo, name: "Kandyan Dance — Beginners", grade: "Age 5–8", t: ruwanthi, day: 6, s: "08:00", e: "10:00", fee: 2500, room: "Hall A" },
    { branchId: colombo, name: "Kandyan Dance — Intermediate", grade: "Age 9–14", t: ruwanthi, day: 6, s: "10:30", e: "12:30", fee: 3000, room: "Hall A" },
    { branchId: colombo, name: "Low Country Dance", grade: "All ages", t: kasun, day: 0, s: "09:00", e: "11:00", fee: 3000, room: "Hall B" },
    { branchId: colombo, name: "Exam Class — Grade 5 practical", grade: "Grade 5 exam", t: ruwanthi, day: 0, s: "14:00", e: "16:00", fee: 3500, room: "Hall A" },
    { branchId: colombo, name: "Kids Creative Dance", grade: "Age 3–5", t: nadeesha, day: 2, s: "16:00", e: "17:00", fee: 2000, room: "Hall B" },
    { branchId: colombo, name: "Sabaragamuwa Dance", grade: "Age 10+", t: nadeesha, day: 3, s: "16:00", e: "18:00", fee: 2800, room: "Hall A" },
    { branchId: colombo, name: "Adult Fitness Dance", grade: "Adults", t: kasun, day: 4, s: "18:00", e: "19:30", fee: 2500, room: "Hall B" },
    { branchId: colombo, name: "Exam Class — Grade 8 theory", grade: "Grade 8 exam", t: ruwanthi, day: 5, s: "16:00", e: "18:00", fee: 3500, room: "Room 2" },
    { branchId: kandy, name: "Kandyan Dance — Kandy beginners", grade: "Age 5–10", t: dilini, day: 1, s: "16:00", e: "18:00", fee: 2500, room: "Main hall" },
    { branchId: kandy, name: "Kandyan Dance — Kandy weekend", grade: "All ages", t: dilini, day: 6, s: "14:00", e: "16:00", fee: 2800, room: "Main hall" },
  ];
  const classRows = [];
  for (const c of CLASSES) {
    const [r] = await db.insert(schema.classes).values({ branchId: c.branchId, name: c.name, grade: c.grade, teacherId: c.t.id, dayOfWeek: c.day, startTime: c.s, endTime: c.e, room: c.room, feeCents: rs(c.fee), cutPct: 30 }).returning();
    classRows.push(r);
  }
  const since = addDays(today, -95);
  const students: { id: string; branchId: string; classIds: string[] }[] = [];
  for (let i = 0; i < 56; i++) {
    const branchId = i < 44 ? colombo : kandy;
    const mine = classRows.filter((c) => c.branchId === branchId);
    const classIds = [...new Set(Array.from({ length: rnd() < 0.35 ? 2 : 1 }, () => pick(mine).id))];
    const [{ n }] = (await db.execute<{ n: string }>(sql`select nextval('student_code_seq')::text as n`)).rows;
    const name = person();
    const [s] = await db.insert(schema.students).values({
      code: `STU-${n.padStart(5, "0")}`, name, grade: `Grade ${int(1, 11)}`, school: pick(SCHOOLS), parentName: `${pick(["Mr.", "Mrs."])} ${name.split(" ")[1]}`,
      parentPhone: phone(), branchId, smsOn: false, notes: "Demo student",
    }).returning();
    await db.insert(schema.enrolments).values(classIds.map((classId) => ({ studentId: s.id, classId, since })));
    students.push({ id: s.id, branchId, classIds });
  }
  console.log(`✓ ${classRows.length} classes, ${students.length} students`);

  // ---- attendance (last 6 weeks) and fees (last 3 months)
  const classQueue: ReturnType<typeof op>[] = [];
  for (let daysAgo = 42; daysAgo >= 0; daysAgo--) {
    const date = addDays(today, -daysAgo);
    for (const c of classRows.filter((x) => x.dayOfWeek === weekday(date))) {
      if (date === today && at(date, c.startTime) !== new Date(`${date}T${c.startTime}:00+05:30`).toISOString()) continue; // not started yet today
      for (const s of students.filter((x) => x.classIds.includes(c.id))) {
        if (rnd() < 0.85) classQueue.push(op("attendance.mark", { id: randomUUID(), studentId: s.id, classId: c.id, date, at: at(date, c.startTime) }, at(date, c.startTime)));
      }
    }
  }
  const months = [month(addDays(today, -62)), month(addDays(today, -31)), month(today)].filter((m, i, a) => a.indexOf(m) === i);
  const paid = new Map<string, number>(); // teacherId|month -> cents collected
  for (const m of months) {
    const current = m === month(today);
    for (const s of students) {
      for (const classId of s.classIds) {
        if (rnd() > (current ? 0.6 : 0.92)) continue;
        const c = classRows.find((x) => x.id === classId)!;
        const day = current ? Math.min(Number(today.slice(8)), int(1, 12)) : int(1, 15);
        const date = `${m}-${String(day).padStart(2, "0")}`;
        classQueue.push(op("fee.pay", { id: randomUUID(), studentId: s.id, classId, month: m, amountCents: c.feeCents, method: pick(["cash", "cash", "bank", "online"]), paidAt: at(date, "09:30") }, at(date, "09:30")));
        const key = `${c.teacherId}|${c.branchId}|${m}`;
        paid.set(key, (paid.get(key) ?? 0) + c.feeCents);
      }
    }
  }
  for (let i = 0; i < classQueue.length; i += 300) await check("Classes", await classOps(actor, classQueue.slice(i, i + 300)));
  console.log(`✓ attendance and fee receipts (${classQueue.length} records)`);

  // ---- expenses and teacher payments (finished months only)
  const teacherName = new Map([ruwanthi, kasun, nadeesha, dilini].map((t) => [t.id, t.name]));
  for (const m of months) {
    const current = m === month(today);
    const d = (day: number) => `${m}-${String(day).padStart(2, "0")}`;
    const rows = [
      { entryDate: d(1), branchId: colombo, category: "Rent", paidTo: "Building owner", description: "Studio rent", amountCents: rs(85000), method: "bank" as const },
      { entryDate: d(1), branchId: kandy, category: "Rent", paidTo: "Hall owner", description: "Kandy hall rent", amountCents: rs(35000), method: "bank" as const },
      { entryDate: d(10), branchId: colombo, category: "Electricity", paidTo: "CEB", description: "Electricity bill", amountCents: rs(int(11000, 16000)), method: "online" as const },
      { entryDate: d(12), branchId: colombo, category: "Water", paidTo: "NWSDB", description: "Water bill", amountCents: rs(int(2000, 3500)), method: "online" as const },
      { entryDate: d(14), branchId: colombo, category: "Phone & internet", paidTo: "Dialog", description: "Fibre + phone", amountCents: rs(6500), method: "online" as const },
      { entryDate: d(18), branchId: colombo, category: "Costume repairs & cleaning", paidTo: "Laundry", description: "Dry cleaning after returns", amountCents: rs(int(8000, 15000)), method: "cash" as const },
      { entryDate: d(25), branchId: colombo, category: "Staff salaries", paidTo: "Counter staff", description: "Counter staff salary", amountCents: rs(45000), method: "bank" as const },
      { entryDate: d(20), branchId: colombo, category: "Marketing", paidTo: "Facebook", description: "Facebook page boost", amountCents: rs(5000), method: "card" as const },
    ];
    // This month: only bills already due by today; teachers are paid after the month ends
    const due = rows.filter((r) => r.entryDate <= today);
    if (due.length) await db.insert(schema.expenses).values(due.map((r) => ({ ...r, createdBy: owner.id })));
    if (current) continue;
    for (const [key, cents] of paid) {
      const [teacherId, branchId, mm] = key.split("|");
      if (mm !== m) continue;
      const amountCents = Math.round((cents * 70) / 100);
      const [e] = await db.insert(schema.expenses).values({ entryDate: d(28), branchId, category: "Teacher payments", paidTo: teacherName.get(teacherId), description: `${m} class fees share`, amountCents, method: "bank", createdBy: owner.id }).returning();
      await db.insert(schema.salaryPayments).values({ teacherId, branchId, month: m, amountCents, method: "bank", expenseId: e.id, paidBy: owner.id, paidAt: new Date(`${d(28)}T12:00:00+05:30`) });
    }
  }
  await db.insert(schema.incomeEntries).values({ entryDate: addDays(today, -20), branchId: colombo, source: "manual", description: "Stage show performance fee — hotel", amountCents: rs(40000), method: "bank", createdBy: owner.id });
  console.log("✓ expenses and teacher payments");

  // The audit trail is written at seed time; move each entry to when it happened
  await db.execute(sql`update audit_log a set at = f.paid_at from fee_payments f where a.action = 'fee_paid' and a.entity_id = f.id::text`);
  await db.execute(sql`update audit_log a set at = r.issued_at from rentals r where a.action = 'items_issued' and a.entity_id = r.id::text`);
  await db.execute(sql`update audit_log a set at = x.back from (select rental_id, max(returned_at) as back from rental_items group by rental_id) x where a.action = 'items_returned' and a.entity_id = x.rental_id::text`);
  await db.execute(sql`update audit_log a set at = r.settled_at from rentals r where a.action = 'deposit_settled' and a.entity_id = r.id::text and r.settled_at is not null`);
  await db.execute(sql`update audit_log a set at = c.created_at from customers c where a.action = 'customer_saved' and a.entity_id = c.id::text`);
  await db.execute(sql`update audit_log a set at = s.sold_at from sales s where a.action = 'sale_made' and a.entity_id = s.id::text`);
  await db.execute(sql`update sync_ops set received_at = made_at where device_id = ${DEVICE}`);

  console.log(`
Demo data is ready. Sign in at /login with any of these (password for all: ${password}):
${LOGINS.map((l) => `  ${l.phone}  ${l.name.padEnd(22)} ${l.use}`).join("\n")}
`);
}

main()
  .then(() => process.exit(0))
  .catch((e) => {
    console.error(`\n✗ ${e instanceof Error ? e.message : e}`);
    process.exit(1);
  });
