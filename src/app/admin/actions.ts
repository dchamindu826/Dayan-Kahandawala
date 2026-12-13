"use server";

import { revalidatePath } from "next/cache";
import { randomInt } from "node:crypto";
import { and, eq, ne, sql } from "drizzle-orm";
import { z } from "zod";
import { db, schema } from "@/db";
import { assertPermission, audit, hashPassword } from "@/lib/auth";
import { ALL_PERMISSIONS } from "@/lib/permissions";
import { normalizePhone } from "@/lib/phone";

export type FormResult = { ok?: boolean; error?: string; tempPassword?: string; message?: string } | undefined;

const fail = (error: string): FormResult => ({ error });
const refresh = () => {
  revalidatePath("/admin", "layout");
};

/** Readable one-time password an admin passes on to the new user (e.g. "kandy-4821-ves"). */
function tempPassword() {
  const words = ["ves", "geta", "bera", "pantheru", "raban", "udekki", "thalam", "kandy", "naiyandi", "vannam"];
  const w = () => words[randomInt(words.length)];
  return `${w()}-${randomInt(1000, 9999)}-${w()}`;
}

// ---------------- users ----------------
const userSchema = z.object({
  name: z.string().trim().min(2, "Enter the full name"),
  phone: z.string(),
  roleId: z.string().uuid("Pick a role"),
});

export async function createUser(_: FormResult, fd: FormData): Promise<FormResult> {
  const me = await assertPermission("admin.users");
  const p = userSchema.safeParse(Object.fromEntries(fd));
  if (!p.success) return fail(p.error.issues[0].message);
  const phone = normalizePhone(p.data.phone);
  if (!phone) return fail("Enter a valid mobile number (07X XXX XXXX)");
  const role = await db.query.roles.findFirst({ where: eq(schema.roles.id, p.data.roleId) });
  if (!role) return fail("Pick a role");
  if (role.isSuperAdmin && !me.isSuperAdmin) return fail("Only a super admin can create another super admin");
  const exists = await db.query.users.findFirst({ where: eq(schema.users.phone, phone) });
  if (exists) return fail("A user with this mobile number already exists");

  const pw = tempPassword();
  const branchIds = fd.getAll("branchIds").map(String).filter(Boolean);
  const [u] = await db
    .insert(schema.users)
    .values({ name: p.data.name, phone, roleId: role.id, passwordHash: await hashPassword(pw), mustChangePassword: true })
    .returning({ id: schema.users.id });
  if (branchIds.length) await db.insert(schema.userBranches).values(branchIds.map((branchId) => ({ userId: u.id, branchId })));
  await audit({ userId: me.id, system: "admin", action: "user_created", entity: "user", entityId: u.id, details: { name: p.data.name, phone, role: role.name } });
  refresh();
  return { ok: true, tempPassword: pw, message: `${p.data.name} can now sign in with ${phone}` };
}

export async function updateUser(_: FormResult, fd: FormData): Promise<FormResult> {
  const me = await assertPermission("admin.users");
  const id = String(fd.get("id"));
  const p = userSchema.safeParse(Object.fromEntries(fd));
  if (!p.success) return fail(p.error.issues[0].message);
  const phone = normalizePhone(p.data.phone);
  if (!phone) return fail("Enter a valid mobile number (07X XXX XXXX)");
  const target = await db.query.users.findFirst({ where: eq(schema.users.id, id), with: { role: true } });
  if (!target) return fail("User not found");
  const role = await db.query.roles.findFirst({ where: eq(schema.roles.id, p.data.roleId) });
  if (!role) return fail("Pick a role");
  if ((role.isSuperAdmin || target.role.isSuperAdmin) && !me.isSuperAdmin) return fail("Only a super admin can change a super admin");
  const clash = await db.query.users.findFirst({ where: and(eq(schema.users.phone, phone), ne(schema.users.id, id)) });
  if (clash) return fail("Another user already has this mobile number");
  const active = fd.get("active") === "on";
  if (id === me.id && !active) return fail("You cannot disable your own account");
  if (target.role.isSuperAdmin && (!role.isSuperAdmin || !active) && (await superAdminCount()) <= 1) {
    return fail("This is the last active super admin. Make someone else super admin first.");
  }

  await db.update(schema.users).set({ name: p.data.name, phone, roleId: role.id, active, updatedAt: new Date() }).where(eq(schema.users.id, id));
  await db.delete(schema.userBranches).where(eq(schema.userBranches.userId, id));
  const branchIds = fd.getAll("branchIds").map(String).filter(Boolean);
  if (branchIds.length) await db.insert(schema.userBranches).values(branchIds.map((branchId) => ({ userId: id, branchId })));
  if (!active) await db.delete(schema.sessions).where(eq(schema.sessions.userId, id));
  await audit({ userId: me.id, system: "admin", action: "user_updated", entity: "user", entityId: id, details: { name: p.data.name, phone, role: role.name, active } });
  refresh();
  return { ok: true };
}

export async function resetPassword(_: FormResult, fd: FormData): Promise<FormResult> {
  const me = await assertPermission("admin.users");
  const id = String(fd.get("id"));
  const target = await db.query.users.findFirst({ where: eq(schema.users.id, id), with: { role: true } });
  if (!target) return fail("User not found");
  if (target.role.isSuperAdmin && !me.isSuperAdmin) return fail("Only a super admin can reset a super admin");
  const pw = tempPassword();
  await db.update(schema.users).set({ passwordHash: await hashPassword(pw), mustChangePassword: true, updatedAt: new Date() }).where(eq(schema.users.id, id));
  await db.delete(schema.sessions).where(eq(schema.sessions.userId, id));
  await audit({ userId: me.id, system: "admin", action: "password_reset", entity: "user", entityId: id });
  refresh();
  return { ok: true, tempPassword: pw, message: `New one-time password for ${target.name}` };
}

async function superAdminCount() {
  const [{ n }] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(schema.users)
    .innerJoin(schema.roles, eq(schema.users.roleId, schema.roles.id))
    .where(and(eq(schema.roles.isSuperAdmin, true), eq(schema.users.active, true)));
  return n;
}

// ---------------- roles ----------------
const roleSchema = z.object({
  name: z.string().trim().min(2, "Enter a role name").max(80),
  description: z.string().trim().max(200).optional(),
});

export async function saveRole(_: FormResult, fd: FormData): Promise<FormResult> {
  const me = await assertPermission("admin.users");
  const id = String(fd.get("id") || "");
  const p = roleSchema.safeParse(Object.fromEntries(fd));
  if (!p.success) return fail(p.error.issues[0].message);
  const permissions = fd.getAll("permissions").map(String).filter((k) => ALL_PERMISSIONS.includes(k));
  const clash = await db.query.roles.findFirst({ where: id ? and(eq(schema.roles.name, p.data.name), ne(schema.roles.id, id)) : eq(schema.roles.name, p.data.name) });
  if (clash) return fail("A role with this name already exists");

  if (id) {
    const role = await db.query.roles.findFirst({ where: eq(schema.roles.id, id) });
    if (!role) return fail("Role not found");
    if (role.isSuperAdmin) return fail("The super admin role always has every permission and cannot be edited");
    await db.update(schema.roles).set({ name: p.data.name, description: p.data.description || null, permissions, updatedAt: new Date() }).where(eq(schema.roles.id, id));
    await audit({ userId: me.id, system: "admin", action: "role_updated", entity: "role", entityId: id, details: { name: p.data.name, permissions } });
  } else {
    const [r] = await db.insert(schema.roles).values({ name: p.data.name, description: p.data.description || null, permissions }).returning({ id: schema.roles.id });
    await audit({ userId: me.id, system: "admin", action: "role_created", entity: "role", entityId: r.id, details: { name: p.data.name, permissions } });
  }
  refresh();
  return { ok: true };
}

export async function deleteRole(_: FormResult, fd: FormData): Promise<FormResult> {
  const me = await assertPermission("admin.users");
  const id = String(fd.get("id"));
  const role = await db.query.roles.findFirst({ where: eq(schema.roles.id, id) });
  if (!role) return fail("Role not found");
  if (role.isSuperAdmin) return fail("The super admin role cannot be deleted");
  const [{ n }] = await db.select({ n: sql<number>`count(*)::int` }).from(schema.users).where(eq(schema.users.roleId, id));
  if (n > 0) return fail(`${n} user(s) still have this role. Move them to another role first.`);
  await db.delete(schema.roles).where(eq(schema.roles.id, id));
  await audit({ userId: me.id, system: "admin", action: "role_deleted", entity: "role", entityId: id, details: { name: role.name } });
  refresh();
  return { ok: true };
}

// ---------------- branches ----------------
const branchSchema = z.object({
  name: z.string().trim().min(2, "Enter the branch name").max(120),
  address: z.string().trim().max(300).optional(),
  phone: z.string().trim().optional(),
});

export async function saveBranch(_: FormResult, fd: FormData): Promise<FormResult> {
  const me = await assertPermission("admin.branches");
  const id = String(fd.get("id") || "");
  const p = branchSchema.safeParse(Object.fromEntries(fd));
  if (!p.success) return fail(p.error.issues[0].message);
  let phone: string | null = null;
  if (p.data.phone) {
    phone = normalizePhone(p.data.phone) ?? (/^0\d{9}$/.test(p.data.phone.replace(/\D/g, "")) ? p.data.phone.replace(/\D/g, "") : null);
    if (!phone) return fail("Enter a valid phone number");
  }
  const values = {
    name: p.data.name,
    address: p.data.address || null,
    phone,
    hasPos: fd.get("hasPos") === "on",
    hasClasses: fd.get("hasClasses") === "on",
  };
  const clash = await db.query.branches.findFirst({ where: id ? and(eq(schema.branches.name, values.name), ne(schema.branches.id, id)) : eq(schema.branches.name, values.name) });
  if (clash) return fail("A branch with this name already exists");
  if (id) {
    await db.update(schema.branches).set({ ...values, updatedAt: new Date() }).where(eq(schema.branches.id, id));
    await audit({ userId: me.id, system: "admin", action: "branch_updated", entity: "branch", entityId: id, details: values });
  } else {
    const [b] = await db.insert(schema.branches).values(values).returning({ id: schema.branches.id });
    await audit({ userId: me.id, system: "admin", action: "branch_created", entity: "branch", entityId: b.id, details: values });
  }
  refresh();
  return { ok: true };
}
