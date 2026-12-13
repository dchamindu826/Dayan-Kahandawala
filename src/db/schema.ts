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
export const INCOME_SOURCES = ["pos_rent", "pos_damage", "pos_other", "class_fee", "manual"] as const;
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

export const ITEM_STATUS = ["in_stock", "rented", "damaged", "lost", "retired"] as const;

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

export const MOVE_TYPES = ["stock_in", "rent_out", "return_in", "damaged", "repaired", "lost", "found", "retired"] as const;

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
