import {
  pgTable,
  uuid,
  text,
  varchar,
  boolean,
  timestamp,
  jsonb,
  serial,
  primaryKey,
  index,
  uniqueIndex,
  date,
  bigint,
  integer,
  customType,
} from "drizzle-orm/pg-core";
import { relations, sql } from "drizzle-orm";

/*
 * Core tables shared by the Admin panel, the POS and the Class dashboard.
 *
 * Primary keys are UUIDs so the installable POS / Class apps can create records
 * while offline and sync them later without id clashes.
 */

const timestamps = {
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
};

export const branches = pgTable("branches", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: varchar("name", { length: 120 }).notNull().unique(),
  address: text("address"),
  phone: varchar("phone", { length: 20 }),
  hasPos: boolean("has_pos").notNull().default(false),
  hasClasses: boolean("has_classes").notNull().default(true),
  ...timestamps,
});

export const roles = pgTable("roles", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: varchar("name", { length: 80 }).notNull().unique(),
  description: text("description"),
  // Permission keys from src/lib/permissions.ts, e.g. "pos.punch_out"
  permissions: text("permissions")
    .array()
    .notNull()
    .default(sql`'{}'::text[]`),
  // Super admin: always every permission, cannot be edited or deleted
  isSuperAdmin: boolean("is_super_admin").notNull().default(false),
  ...timestamps,
});

export const users = pgTable(
  "users",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    name: varchar("name", { length: 120 }).notNull(),
    // Login id: Sri Lankan mobile number stored as 07XXXXXXXX
    phone: varchar("phone", { length: 10 }).notNull().unique(),
    passwordHash: text("password_hash").notNull(),
    roleId: uuid("role_id")
      .notNull()
      .references(() => roles.id, { onDelete: "restrict" }),
    active: boolean("active").notNull().default(true),
    // Set when an admin creates the user or resets the password
    mustChangePassword: boolean("must_change_password").notNull().default(true),
    lastLoginAt: timestamp("last_login_at", { withTimezone: true }),
    ...timestamps,
  },
  (t) => [index("users_role_idx").on(t.roleId)],
);

export const userBranches = pgTable(
  "user_branches",
  {
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    branchId: uuid("branch_id")
      .notNull()
      .references(() => branches.id, { onDelete: "cascade" }),
  },
  (t) => [primaryKey({ columns: [t.userId, t.branchId] })],
);

export const sessions = pgTable(
  "sessions",
  {
    // SHA-256 of the session token; the token itself only lives in the cookie
    id: varchar("id", { length: 64 }).primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    userAgent: text("user_agent"),
    ip: varchar("ip", { length: 64 }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index("sessions_user_idx").on(t.userId)],
);

export const loginAttempts = pgTable(
  "login_attempts",
  {
    id: serial("id").primaryKey(),
    phone: varchar("phone", { length: 20 }).notNull(),
    ip: varchar("ip", { length: 64 }),
    success: boolean("success").notNull(),
    at: timestamp("at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index("login_attempts_phone_at_idx").on(t.phone, t.at), index("login_attempts_ip_at_idx").on(t.ip, t.at)],
);

export const auditLog = pgTable(
  "audit_log",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    at: timestamp("at", { withTimezone: true }).defaultNow().notNull(),
    userId: uuid("user_id").references(() => users.id, { onDelete: "set null" }),
    // "auth" | "admin" | "pos" | "classes"
    system: varchar("system", { length: 16 }).notNull(),
    action: varchar("action", { length: 80 }).notNull(),
    entity: varchar("entity", { length: 40 }),
    entityId: varchar("entity_id", { length: 64 }),
    branchId: uuid("branch_id").references(() => branches.id, { onDelete: "set null" }),
    details: jsonb("details"),
  },
  (t) => [index("audit_at_idx").on(t.at), index("audit_user_idx").on(t.userId)],
);

export const rolesRelations = relations(roles, ({ many }) => ({ users: many(users) }));
export const usersRelations = relations(users, ({ one, many }) => ({
  role: one(roles, { fields: [users.roleId], references: [roles.id] }),
  branches: many(userBranches),
}));
export const userBranchesRelations = relations(userBranches, ({ one }) => ({
  user: one(users, { fields: [userBranches.userId], references: [users.id] }),
  branch: one(branches, { fields: [userBranches.branchId], references: [branches.id] }),
}));
export const branchesRelations = relations(branches, ({ many }) => ({ users: many(userBranches) }));

// ---------------------------------------------------------------------------
// Phase 2 — money in and out
// Amounts are whole cents (Rs. 1,250.50 = 125050) so totals never round wrongly.
// Entries are never deleted: a wrong entry is voided with a reason (kept for audit).
// ---------------------------------------------------------------------------

/** "manual" = typed in the Admin panel. The others are written automatically by POS / Classes. */
export const INCOME_SOURCES = ["pos_rent", "pos_damage", "pos_sale", "pos_order", "pos_other", "class_fee", "manual"] as const;
export const PAYMENT_METHODS = ["cash", "bank", "card", "online"] as const;

export const incomeEntries = pgTable(
  "income_entries",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    entryDate: date("entry_date", { mode: "string" }).notNull(),
    branchId: uuid("branch_id").references(() => branches.id, { onDelete: "restrict" }),
    source: varchar("source", { length: 16, enum: INCOME_SOURCES }).notNull(),
    description: varchar("description", { length: 200 }).notNull(),
    amountCents: bigint("amount_cents", { mode: "number" }).notNull(),
    method: varchar("method", { length: 10, enum: PAYMENT_METHODS }).notNull().default("cash"),
    // Link to the POS bill / class fee receipt that created it (Phase 3/4)
    refType: varchar("ref_type", { length: 24 }),
    refId: varchar("ref_id", { length: 64 }),
    createdBy: uuid("created_by").references(() => users.id, { onDelete: "set null" }),
    voidedAt: timestamp("voided_at", { withTimezone: true }),
    voidedBy: uuid("voided_by").references(() => users.id, { onDelete: "set null" }),
    voidReason: varchar("void_reason", { length: 200 }),
    ...timestamps,
  },
  (t) => [
    index("income_date_idx").on(t.entryDate),
    index("income_branch_date_idx").on(t.branchId, t.entryDate),
    uniqueIndex("income_ref_uq").on(t.refType, t.refId),
  ],
);

export const expenses = pgTable(
  "expenses",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    entryDate: date("entry_date", { mode: "string" }).notNull(),
    branchId: uuid("branch_id").references(() => branches.id, { onDelete: "restrict" }),
    category: varchar("category", { length: 60 }).notNull(),
    description: varchar("description", { length: 200 }),
    paidTo: varchar("paid_to", { length: 120 }),
    amountCents: bigint("amount_cents", { mode: "number" }).notNull(),
    method: varchar("method", { length: 10, enum: PAYMENT_METHODS }).notNull().default("cash"),
    createdBy: uuid("created_by").references(() => users.id, { onDelete: "set null" }),
    voidedAt: timestamp("voided_at", { withTimezone: true }),
    voidedBy: uuid("voided_by").references(() => users.id, { onDelete: "set null" }),
    voidReason: varchar("void_reason", { length: 200 }),
    ...timestamps,
  },
  (t) => [index("expense_date_idx").on(t.entryDate), index("expense_branch_date_idx").on(t.branchId, t.entryDate)],
);

// ===========================================================================
// Phase 3 — Costume POS
// ===========================================================================

const bytea = customType<{ data: Buffer; driverData: Buffer }>({ dataType: () => "bytea" });

/** Photos (costume sets, parts, stock-in). Resized on the device before upload, served from /api/media/:id. */
export const media = pgTable("media", {
  id: uuid("id").primaryKey().defaultRandom(),
  mime: varchar("mime", { length: 40 }).notNull(),
  bytes: bytea("bytes").notNull(),
  width: integer("width"),
  height: integer("height"),
  createdBy: uuid("created_by").references(() => users.id, { onDelete: "set null" }),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

/** Main category, e.g. "Kandyan Female Costume" with code KAN. */
export const costumeCategories = pgTable("costume_categories", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: varchar("name", { length: 120 }).notNull(),
  code: varchar("code", { length: 8 }).notNull().unique(),
  description: text("description"),
  ...timestamps,
});

/** A full costume design inside a category, e.g. SET A. */
export const costumeSets = pgTable(
  "costume_sets",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    categoryId: uuid("category_id")
      .notNull()
      .references(() => costumeCategories.id, { onDelete: "restrict" }),
    name: varchar("name", { length: 120 }).notNull(),
    code: varchar("code", { length: 8 }).notNull(),
    description: text("description"),
    photoId: uuid("photo_id").references(() => media.id, { onDelete: "set null" }),
    ...timestamps,
  },
  (t) => [uniqueIndex("sets_cat_code_uq").on(t.categoryId, t.code)],
);

export const PART_KINDS = ["costume", "jewellery"] as const;

/** One piece type of a set (Blouse, Crown…). setId null = shared jewellery pool. */
export const costumeParts = pgTable(
  "costume_parts",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    setId: uuid("set_id").references(() => costumeSets.id, { onDelete: "restrict" }),
    name: varchar("name", { length: 120 }).notNull(),
    code: varchar("code", { length: 10 }).notNull(),
    kind: varchar("kind", { length: 10, enum: PART_KINDS }).notNull().default("costume"),
    qtyPerSet: integer("qty_per_set").notNull().default(1),
    // Replacement value, charged when a piece is lost
    valueCents: bigint("value_cents", { mode: "number" }).notNull().default(0),
    // Suggested rent per piece per day (the counter can change the bill total)
    rentPerDayCents: bigint("rent_per_day_cents", { mode: "number" }).notNull().default(0),
    photoId: uuid("photo_id").references(() => media.id, { onDelete: "set null" }),
    lastNo: integer("last_no").notNull().default(0),
    ...timestamps,
  },
  (t) => [uniqueIndex("parts_set_code_uq").on(t.setId, t.code)],
);

export const stockBatches = pgTable("stock_batches", {
  id: uuid("id").primaryKey().defaultRandom(),
  ref: varchar("ref", { length: 60 }),
  supplier: varchar("supplier", { length: 120 }),
  note: text("note"),
  branchId: uuid("branch_id").references(() => branches.id, { onDelete: "restrict" }),
  photoId: uuid("photo_id").references(() => media.id, { onDelete: "set null" }),
  totalCents: bigint("total_cents", { mode: "number" }).notNull().default(0),
  createdBy: uuid("created_by").references(() => users.id, { onDelete: "set null" }),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

export const ITEM_STATUS = ["in_stock", "rented", "damaged", "lost", "retired", "sold"] as const;

/** One physical piece with its own QR code, e.g. KAN-A-HEAD-007. */
export const costumeItems = pgTable(
  "costume_items",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    code: varchar("code", { length: 40 }).notNull().unique(),
    partId: uuid("part_id")
      .notNull()
      .references(() => costumeParts.id, { onDelete: "restrict" }),
    branchId: uuid("branch_id").references(() => branches.id, { onDelete: "restrict" }),
    batchId: uuid("batch_id").references(() => stockBatches.id, { onDelete: "set null" }),
    costCents: bigint("cost_cents", { mode: "number" }).notNull().default(0),
    status: varchar("status", { length: 10, enum: ITEM_STATUS }).notNull().default("in_stock"),
    note: varchar("note", { length: 200 }),
    ...timestamps,
  },
  (t) => [index("items_part_idx").on(t.partId), index("items_status_idx").on(t.status), index("items_updated_idx").on(t.updatedAt)],
);

/**
 * Blank QR labels printed before the stock arrives. They are stuck on the pieces and
 * scanned during stock-in; the label's code then becomes the piece's code.
 */
export const qrLabels = pgTable(
  "qr_labels",
  {
    code: varchar("code", { length: 40 }).primaryKey(),
    batchNo: integer("batch_no").notNull(),
    itemId: uuid("item_id")
      .unique()
      .references(() => costumeItems.id, { onDelete: "set null" }),
    assignedAt: timestamp("assigned_at", { withTimezone: true }),
    voidedAt: timestamp("voided_at", { withTimezone: true }),
    createdBy: uuid("created_by").references(() => users.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index("qr_labels_batch_idx").on(t.batchNo)],
);

export const MOVE_TYPES = ["stock_in", "rent_out", "return_in", "damaged", "repaired", "lost", "found", "retired", "sold", "unsold", "relabel"] as const;

export const itemMovements = pgTable(
  "item_movements",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    itemId: uuid("item_id")
      .notNull()
      .references(() => costumeItems.id, { onDelete: "cascade" }),
    type: varchar("type", { length: 12, enum: MOVE_TYPES }).notNull(),
    rentalId: uuid("rental_id"),
    batchId: uuid("batch_id"),
    note: varchar("note", { length: 200 }),
    userId: uuid("user_id").references(() => users.id, { onDelete: "set null" }),
    at: timestamp("at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index("moves_item_idx").on(t.itemId, t.at)],
);

export const customers = pgTable(
  "customers",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    // Normalised: 123456789V or 200012345678
    nic: varchar("nic", { length: 12 }).notNull().unique(),
    name: varchar("name", { length: 120 }).notNull(),
    phone: varchar("phone", { length: 10 }),
    fbFollower: boolean("fb_follower").notNull().default(false),
    notes: text("notes"),
    ...timestamps,
  },
  (t) => [index("customers_updated_idx").on(t.updatedAt)],
);

export const RENTAL_STATUS = ["open", "returned", "settled"] as const;

export type RentalDiscount = { id: string; name: string; amountCents: number; manual?: boolean };
export type RentalSettlement = { depositCents: number; damageCents: number; missingCents: number; missingItemIds: string[]; refundCents: number };

/** One bill. id is made on the device, so a bill issued offline keeps the same id when it syncs. */
export const rentals = pgTable(
  "rentals",
  {
    id: uuid("id").primaryKey(),
    billCode: varchar("bill_code", { length: 16 }).notNull().unique(),
    customerId: uuid("customer_id")
      .notNull()
      .references(() => customers.id, { onDelete: "restrict" }),
    branchId: uuid("branch_id").references(() => branches.id, { onDelete: "restrict" }),
    event: varchar("event", { length: 120 }),
    outDate: date("out_date", { mode: "string" }).notNull(),
    days: integer("days").notNull(),
    dueDate: date("due_date", { mode: "string" }).notNull(),
    rentCents: bigint("rent_cents", { mode: "number" }).notNull(),
    discountCents: bigint("discount_cents", { mode: "number" }).notNull().default(0),
    netRentCents: bigint("net_rent_cents", { mode: "number" }).notNull(),
    depositCents: bigint("deposit_cents", { mode: "number" }).notNull().default(0),
    discounts: jsonb("discounts").$type<RentalDiscount[]>().notNull().default([]),
    method: varchar("method", { length: 10, enum: PAYMENT_METHODS }).notNull().default("cash"),
    status: varchar("status", { length: 10, enum: RENTAL_STATUS }).notNull().default("open"),
    settlement: jsonb("settlement").$type<RentalSettlement>(),
    settledAt: timestamp("settled_at", { withTimezone: true }),
    // Set when the server found a problem while syncing (e.g. a piece already out on another bill)
    syncIssue: text("sync_issue"),
    createdBy: uuid("created_by").references(() => users.id, { onDelete: "set null" }),
    issuedAt: timestamp("issued_at", { withTimezone: true }).notNull(),
    ...timestamps,
  },
  (t) => [index("rentals_customer_idx").on(t.customerId), index("rentals_status_idx").on(t.status), index("rentals_updated_idx").on(t.updatedAt)],
);

export const rentalItems = pgTable(
  "rental_items",
  {
    rentalId: uuid("rental_id")
      .notNull()
      .references(() => rentals.id, { onDelete: "cascade" }),
    itemId: uuid("item_id")
      .notNull()
      .references(() => costumeItems.id, { onDelete: "restrict" }),
    returnedAt: timestamp("returned_at", { withTimezone: true }),
    returnedBy: uuid("returned_by").references(() => users.id, { onDelete: "set null" }),
    damageCents: bigint("damage_cents", { mode: "number" }).notNull().default(0),
    damageNote: varchar("damage_note", { length: 200 }),
    missing: boolean("missing").notNull().default(false),
  },
  (t) => [primaryKey({ columns: [t.rentalId, t.itemId] }), index("rental_items_item_idx").on(t.itemId)],
);

export const DISCOUNT_CONDS = ["ALL", "FB", "NEW", "TIER", "BIG"] as const;

export const loyaltyDiscounts = pgTable("loyalty_discounts", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: varchar("name", { length: 80 }).notNull(),
  cond: varchar("cond", { length: 6, enum: DISCOUNT_CONDS }).notNull(),
  // TIER: tier id · BIG: minimum pieces
  param: varchar("param", { length: 40 }),
  kind: varchar("kind", { length: 5, enum: ["FIXED", "PCT"] }).notNull(),
  // FIXED: cents · PCT: whole percent
  value: integer("value").notNull(),
  once: boolean("once").notNull().default(false),
  active: boolean("active").notNull().default(true),
  sort: integer("sort").notNull().default(0),
  ...timestamps,
});

export const POINT_RULES = ["WELCOME", "PER_ISSUE", "PER_PIECE", "ON_TIME", "LATE_DAY"] as const;

export const loyaltyRules = pgTable("loyalty_rules", {
  type: varchar("type", { length: 10, enum: POINT_RULES }).primaryKey(),
  points: integer("points").notNull(),
  active: boolean("active").notNull().default(true),
  ...timestamps,
});

export const loyaltyTiers = pgTable("loyalty_tiers", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: varchar("name", { length: 40 }).notNull(),
  minPoints: integer("min_points").notNull(),
  benefit: varchar("benefit", { length: 160 }),
  ...timestamps,
});

// ===========================================================================
// POS — sales and made-to-order work
// ===========================================================================

/** Things sold only (not rented), counted by quantity, e.g. bells, make-up, flowers. */
export const products = pgTable(
  "products",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    code: varchar("code", { length: 40 }).notNull().unique(),
    name: varchar("name", { length: 120 }).notNull(),
    priceCents: bigint("price_cents", { mode: "number" }).notNull().default(0),
    costCents: bigint("cost_cents", { mode: "number" }).notNull().default(0),
    stockQty: integer("stock_qty").notNull().default(0),
    lowAt: integer("low_at").notNull().default(0),
    active: boolean("active").notNull().default(true),
    note: varchar("note", { length: 200 }),
    ...timestamps,
  },
  (t) => [index("products_updated_idx").on(t.updatedAt)],
);

export const PRODUCT_MOVES = ["stock_in", "sold", "adjust", "unsold"] as const;
export const productMoves = pgTable(
  "product_moves",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    productId: uuid("product_id")
      .notNull()
      .references(() => products.id, { onDelete: "cascade" }),
    type: varchar("type", { length: 10, enum: PRODUCT_MOVES }).notNull(),
    qty: integer("qty").notNull(),
    branchId: uuid("branch_id").references(() => branches.id, { onDelete: "set null" }),
    saleId: uuid("sale_id"),
    note: varchar("note", { length: 200 }),
    userId: uuid("user_id").references(() => users.id, { onDelete: "set null" }),
    at: timestamp("at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index("product_moves_product_idx").on(t.productId, t.at)],
);

/** One sale at the counter. The id is made on the device so offline sales sync once. */
export const sales = pgTable(
  "sales",
  {
    id: uuid("id").primaryKey(),
    code: varchar("code", { length: 16 }).notNull().unique(),
    branchId: uuid("branch_id").references(() => branches.id, { onDelete: "restrict" }),
    buyerName: varchar("buyer_name", { length: 120 }),
    buyerPhone: varchar("buyer_phone", { length: 20 }),
    subtotalCents: bigint("subtotal_cents", { mode: "number" }).notNull(),
    discountCents: bigint("discount_cents", { mode: "number" }).notNull().default(0),
    totalCents: bigint("total_cents", { mode: "number" }).notNull(),
    method: varchar("method", { length: 10, enum: PAYMENT_METHODS }).notNull().default("cash"),
    note: varchar("note", { length: 200 }),
    soldAt: timestamp("sold_at", { withTimezone: true }).notNull(),
    createdBy: uuid("created_by").references(() => users.id, { onDelete: "set null" }),
    syncIssue: varchar("sync_issue", { length: 300 }),
    voidedAt: timestamp("voided_at", { withTimezone: true }),
    voidedBy: uuid("voided_by").references(() => users.id, { onDelete: "set null" }),
    voidReason: varchar("void_reason", { length: 200 }),
    ...timestamps,
  },
  (t) => [index("sales_sold_idx").on(t.soldAt), index("sales_updated_idx").on(t.updatedAt)],
);

export const SALE_LINE_KINDS = ["piece", "product", "custom"] as const;
export const saleLines = pgTable(
  "sale_lines",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    saleId: uuid("sale_id")
      .notNull()
      .references(() => sales.id, { onDelete: "cascade" }),
    kind: varchar("kind", { length: 8, enum: SALE_LINE_KINDS }).notNull(),
    itemId: uuid("item_id").references(() => costumeItems.id, { onDelete: "set null" }),
    productId: uuid("product_id").references(() => products.id, { onDelete: "set null" }),
    description: varchar("description", { length: 160 }).notNull(),
    qty: integer("qty").notNull().default(1),
    unitCents: bigint("unit_cents", { mode: "number" }).notNull(),
    lineCents: bigint("line_cents", { mode: "number" }).notNull(),
  },
  (t) => [index("sale_lines_sale_idx").on(t.saleId)],
);

/** Made to order when stock is short: made by the studio, then rented or sold. */
export const ORDER_KINDS = ["rent", "sell"] as const;
export const ORDER_STATUS = ["ordered", "making", "ready", "delivered", "returned", "closed", "cancelled"] as const;
export const orders = pgTable(
  "orders",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    code: varchar("code", { length: 16 }).notNull().unique(),
    branchId: uuid("branch_id").references(() => branches.id, { onDelete: "restrict" }),
    kind: varchar("kind", { length: 4, enum: ORDER_KINDS }).notNull(),
    status: varchar("status", { length: 10, enum: ORDER_STATUS }).notNull().default("ordered"),
    buyerName: varchar("buyer_name", { length: 120 }).notNull(),
    buyerPhone: varchar("buyer_phone", { length: 20 }),
    buyerNic: varchar("buyer_nic", { length: 12 }),
    // [{ description, qty, unitCents }]
    lines: jsonb("lines").$type<{ description: string; qty: number; unitCents: number }[]>().notNull(),
    totalCents: bigint("total_cents", { mode: "number" }).notNull(),
    depositCents: bigint("deposit_cents", { mode: "number" }).notNull().default(0),
    readyBy: date("ready_by", { mode: "string" }).notNull(),
    eventDate: date("event_date", { mode: "string" }),
    returnBy: date("return_by", { mode: "string" }),
    note: varchar("note", { length: 500 }),
    makerNote: varchar("maker_note", { length: 500 }),
    damageCents: bigint("damage_cents", { mode: "number" }).notNull().default(0),
    damageNote: varchar("damage_note", { length: 200 }),
    createdBy: uuid("created_by").references(() => users.id, { onDelete: "set null" }),
    deliveredAt: timestamp("delivered_at", { withTimezone: true }),
    returnedAt: timestamp("returned_at", { withTimezone: true }),
    closedAt: timestamp("closed_at", { withTimezone: true }),
    cancelledAt: timestamp("cancelled_at", { withTimezone: true }),
    cancelReason: varchar("cancel_reason", { length: 200 }),
    ...timestamps,
  },
  (t) => [index("orders_status_idx").on(t.status, t.readyBy)],
);

/**
 * Money in or out on an order. advance / balance / damage are income;
 * deposit is held money (not income) and refund pays deposit or advance back.
 */
export const ORDER_PAY_KINDS = ["advance", "balance", "deposit", "damage", "refund"] as const;
export const orderPayments = pgTable(
  "order_payments",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orderId: uuid("order_id")
      .notNull()
      .references(() => orders.id, { onDelete: "cascade" }),
    kind: varchar("kind", { length: 8, enum: ORDER_PAY_KINDS }).notNull(),
    amountCents: bigint("amount_cents", { mode: "number" }).notNull(),
    method: varchar("method", { length: 10, enum: PAYMENT_METHODS }).notNull().default("cash"),
    note: varchar("note", { length: 200 }),
    userId: uuid("user_id").references(() => users.id, { onDelete: "set null" }),
    at: timestamp("at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index("order_payments_order_idx").on(t.orderId)],
);

/** Every change sent by a POS device. The op id makes a retried send harmless. */
export const syncOps = pgTable(
  "sync_ops",
  {
    id: uuid("id").primaryKey(),
    deviceId: varchar("device_id", { length: 40 }).notNull(),
    userId: uuid("user_id").references(() => users.id, { onDelete: "set null" }),
    type: varchar("type", { length: 24 }).notNull(),
    payload: jsonb("payload").notNull(),
    status: varchar("status", { length: 10, enum: ["applied", "warning", "rejected"] }).notNull(),
    message: text("message"),
    madeAt: timestamp("made_at", { withTimezone: true }).notNull(),
    receivedAt: timestamp("received_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index("sync_ops_received_idx").on(t.receivedAt)],
);

// ===========================================================================
// Phase 4 — Class dashboard
// ===========================================================================

export const teachers = pgTable("teachers", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: varchar("name", { length: 120 }).notNull(),
  phone: varchar("phone", { length: 10 }),
  nic: varchar("nic", { length: 12 }),
  subject: varchar("subject", { length: 120 }),
  // Optional: the teacher's own sign-in, so they see only their classes
  userId: uuid("user_id").references(() => users.id, { onDelete: "set null" }),
  active: boolean("active").notNull().default(true),
  ...timestamps,
});

export const classes = pgTable(
  "classes",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    branchId: uuid("branch_id")
      .notNull()
      .references(() => branches.id, { onDelete: "restrict" }),
    name: varchar("name", { length: 120 }).notNull(),
    grade: varchar("grade", { length: 60 }),
    teacherId: uuid("teacher_id").references(() => teachers.id, { onDelete: "set null" }),
    // 0 = Sunday … 6 = Saturday
    dayOfWeek: integer("day_of_week").notNull(),
    startTime: varchar("start_time", { length: 5 }).notNull(),
    endTime: varchar("end_time", { length: 5 }).notNull(),
    room: varchar("room", { length: 60 }),
    feeCents: bigint("fee_cents", { mode: "number" }).notNull(),
    // Institute's share of fees collected, in percent; the rest is the teacher's pay
    cutPct: integer("cut_pct").notNull().default(30),
    active: boolean("active").notNull().default(true),
    ...timestamps,
  },
  (t) => [index("classes_branch_idx").on(t.branchId)],
);

/** A class application sent from the public website, followed up by the class desk. */
export const ENQUIRY_STATUS = ["new", "contacted", "joined", "closed"] as const;
export const enquiries = pgTable(
  "enquiries",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    name: varchar("name", { length: 120 }).notNull(),
    phone: varchar("phone", { length: 20 }).notNull(),
    age: integer("age"),
    grade: varchar("grade", { length: 40 }),
    branchId: uuid("branch_id").references(() => branches.id, { onDelete: "set null" }),
    classId: uuid("class_id").references(() => classes.id, { onDelete: "set null" }),
    className: varchar("class_name", { length: 200 }),
    note: varchar("note", { length: 500 }),
    status: varchar("status", { length: 10, enum: ENQUIRY_STATUS }).notNull().default("new"),
    handledBy: uuid("handled_by").references(() => users.id, { onDelete: "set null" }),
    ipHash: varchar("ip_hash", { length: 64 }),
    ...timestamps,
  },
  (t) => [index("enquiries_status_idx").on(t.status, t.createdAt)],
);

export const students = pgTable(
  "students",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    // Printed on the class card QR, e.g. STU-00042
    code: varchar("code", { length: 12 }).notNull().unique(),
    name: varchar("name", { length: 120 }).notNull(),
    grade: varchar("grade", { length: 60 }),
    school: varchar("school", { length: 120 }),
    parentName: varchar("parent_name", { length: 120 }),
    parentPhone: varchar("parent_phone", { length: 10 }),
    branchId: uuid("branch_id")
      .notNull()
      .references(() => branches.id, { onDelete: "restrict" }),
    smsOn: boolean("sms_on").notNull().default(true),
    active: boolean("active").notNull().default(true),
    notes: text("notes"),
    // From the registration form
    fullName: varchar("full_name", { length: 200 }),
    phone: varchar("phone", { length: 10 }),
    whatsapp: varchar("whatsapp", { length: 20 }),
    email: varchar("email", { length: 160 }),
    address: varchar("address", { length: 300 }),
    birthday: varchar("birthday", { length: 60 }),
    // Everything else the form asks (parents, past training, district…), label → answer
    details: jsonb("details").$type<Record<string, string>>(),
    // The A4 QR sheet this student's code was printed on. Each student is printed once; a sheet can be printed again.
    qrSheetNo: integer("qr_sheet_no"),
    ...timestamps,
  },
  (t) => [index("students_branch_idx").on(t.branchId), index("students_updated_idx").on(t.updatedAt), index("students_qr_sheet_idx").on(t.qrSheetNo)],
);

export const REG_STATUS = ["new", "saved", "dismissed"] as const;
export const REG_SOURCES = ["form", "excel", "manual"] as const;

/**
 * A registration waiting in the inbox: from the Google Form, an Excel/CSV upload, or typed in.
 * Staff check and complete the details, then save it as a student.
 */
export const registrations = pgTable(
  "registrations",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    source: varchar("source", { length: 8, enum: REG_SOURCES }).notNull(),
    // Stops the same form answer or spreadsheet row coming in twice
    dedupeKey: varchar("dedupe_key", { length: 64 }).notNull().unique(),
    // The answers exactly as they came, question → answer
    raw: jsonb("raw").$type<Record<string, string>>().notNull(),
    // The editable fields, see REG_FIELDS in lib/classes/registrations
    data: jsonb("data").$type<Record<string, string>>().notNull(),
    branchId: uuid("branch_id").references(() => branches.id, { onDelete: "set null" }),
    classId: uuid("class_id").references(() => classes.id, { onDelete: "set null" }),
    status: varchar("status", { length: 10, enum: REG_STATUS }).notNull().default("new"),
    studentId: uuid("student_id").references(() => students.id, { onDelete: "set null" }),
    submittedAt: timestamp("submitted_at", { withTimezone: true }),
    handledBy: uuid("handled_by").references(() => users.id, { onDelete: "set null" }),
    ...timestamps,
  },
  (t) => [index("registrations_status_idx").on(t.status, t.createdAt)],
);

export const enrolments = pgTable(
  "enrolments",
  {
    studentId: uuid("student_id")
      .notNull()
      .references(() => students.id, { onDelete: "cascade" }),
    classId: uuid("class_id")
      .notNull()
      .references(() => classes.id, { onDelete: "cascade" }),
    since: date("since", { mode: "string" }).notNull(),
    active: boolean("active").notNull().default(true),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [primaryKey({ columns: [t.studentId, t.classId] })],
);

/** id made on the device, so an offline scan keeps the same id when it syncs. One per student, class and day. */
export const attendance = pgTable(
  "attendance",
  {
    id: uuid("id").primaryKey(),
    studentId: uuid("student_id")
      .notNull()
      .references(() => students.id, { onDelete: "cascade" }),
    classId: uuid("class_id")
      .notNull()
      .references(() => classes.id, { onDelete: "cascade" }),
    date: date("date", { mode: "string" }).notNull(),
    at: timestamp("at", { withTimezone: true }).notNull(),
    // "scan" at the portal, or "manual" from the attendance sheet
    how: varchar("how", { length: 8 }).notNull().default("scan"),
    markedBy: uuid("marked_by").references(() => users.id, { onDelete: "set null" }),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [uniqueIndex("attendance_once_uq").on(t.studentId, t.classId, t.date), index("attendance_class_date_idx").on(t.classId, t.date), index("attendance_updated_idx").on(t.updatedAt)],
);

export const feePayments = pgTable(
  "fee_payments",
  {
    id: uuid("id").primaryKey(),
    receiptNo: varchar("receipt_no", { length: 16 }).notNull().unique(),
    studentId: uuid("student_id")
      .notNull()
      .references(() => students.id, { onDelete: "restrict" }),
    classId: uuid("class_id")
      .notNull()
      .references(() => classes.id, { onDelete: "restrict" }),
    // Fee month, YYYY-MM
    month: varchar("month", { length: 7 }).notNull(),
    amountCents: bigint("amount_cents", { mode: "number" }).notNull(),
    method: varchar("method", { length: 10, enum: PAYMENT_METHODS }).notNull().default("cash"),
    branchId: uuid("branch_id").references(() => branches.id, { onDelete: "restrict" }),
    paidAt: timestamp("paid_at", { withTimezone: true }).notNull(),
    createdBy: uuid("created_by").references(() => users.id, { onDelete: "set null" }),
    syncIssue: text("sync_issue"),
    voidedAt: timestamp("voided_at", { withTimezone: true }),
    voidReason: varchar("void_reason", { length: 200 }),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index("fees_student_idx").on(t.studentId), index("fees_class_month_idx").on(t.classId, t.month), index("fees_updated_idx").on(t.updatedAt)],
);

export const salaryPayments = pgTable(
  "salary_payments",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    teacherId: uuid("teacher_id")
      .notNull()
      .references(() => teachers.id, { onDelete: "restrict" }),
    branchId: uuid("branch_id")
      .notNull()
      .references(() => branches.id, { onDelete: "restrict" }),
    month: varchar("month", { length: 7 }).notNull(),
    amountCents: bigint("amount_cents", { mode: "number" }).notNull(),
    method: varchar("method", { length: 10, enum: PAYMENT_METHODS }).notNull().default("cash"),
    expenseId: uuid("expense_id").references(() => expenses.id, { onDelete: "set null" }),
    paidBy: uuid("paid_by").references(() => users.id, { onDelete: "set null" }),
    paidAt: timestamp("paid_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [uniqueIndex("salary_once_uq").on(t.teacherId, t.branchId, t.month)],
);

/** Class dashboard settings: SMS templates and switches (the API key stays in the server's .env). */
export const classSettings = pgTable("class_settings", {
  key: varchar("key", { length: 40 }).primaryKey(),
  value: jsonb("value").notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
});

export const SMS_STATUS = ["queued", "sent", "failed", "off"] as const;

export const smsMessages = pgTable(
  "sms_messages",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    to: varchar("to", { length: 12 }).notNull(),
    text: text("text").notNull(),
    kind: varchar("kind", { length: 12 }).notNull(),
    studentId: uuid("student_id").references(() => students.id, { onDelete: "set null" }),
    branchId: uuid("branch_id").references(() => branches.id, { onDelete: "set null" }),
    // e.g. attendance:<id>, fee:<id>, absent:<class>:<date>:<student> — stops the same message being queued twice
    ref: varchar("ref", { length: 120 }),
    status: varchar("status", { length: 8, enum: SMS_STATUS }).notNull().default("queued"),
    attempts: integer("attempts").notNull().default(0),
    error: text("error"),
    sentAt: timestamp("sent_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [uniqueIndex("sms_ref_uq").on(t.ref), index("sms_status_idx").on(t.status), index("sms_created_idx").on(t.createdAt)],
);
