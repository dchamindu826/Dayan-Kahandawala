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
