"use server";

import { redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { db, schema } from "@/db";
import {
  audit,
  clientInfo,
  createSession,
  destroySession,
  endOtherSessions,
  getUser,
  hashPassword,
  homeFor,
  recordAttempt,
  tooManyAttempts,
  verifyPassword,
} from "@/lib/auth";
import { normalizePhone } from "@/lib/phone";
import { safeNext, systemOfUrl } from "@/lib/urls";
import { systemsFor, ALL_PERMISSIONS } from "@/lib/permissions";

export type LoginState = { error?: string; phone?: string } | undefined;

// Compared against when the phone is unknown, so response time does not reveal which numbers exist
let dummyHash: string | null = null;
const getDummyHash = async () => (dummyHash ??= await hashPassword("not-a-real-password"));

export async function login(_: LoginState, fd: FormData): Promise<LoginState> {
  const rawPhone = String(fd.get("phone") || "");
  // Copying a password often brings a space or line break with it
  const password = String(fd.get("password") || "").trim();
  const phone = normalizePhone(rawPhone);
  if (!phone) return { error: "Enter your mobile number, e.g. 077 123 4567", phone: rawPhone };
  if (!password) return { error: "Enter your password", phone: rawPhone };

  const { ip } = await clientInfo();
  if (await tooManyAttempts(phone, ip)) {
    return { error: "Too many wrong tries. Wait 15 minutes, or ask an admin to reset your password.", phone: rawPhone };
  }

  const [row] = await db
    .select({
      id: schema.users.id,
      hash: schema.users.passwordHash,
      active: schema.users.active,
      mustChange: schema.users.mustChangePassword,
      perms: schema.roles.permissions,
      isSuper: schema.roles.isSuperAdmin,
    })
    .from(schema.users)
    .innerJoin(schema.roles, eq(schema.users.roleId, schema.roles.id))
    .where(eq(schema.users.phone, phone))
    .limit(1);

  const ok = await verifyPassword(password, row?.hash ?? (await getDummyHash()));
  if (!row || !ok) {
    await recordAttempt(phone, ip, false);
    await audit({ system: "auth", action: "login_failed", details: { phone } });
    return { error: "Wrong phone number or password", phone: rawPhone };
  }
  if (!row.active) {
    await recordAttempt(phone, ip, false);
    return { error: "This account is disabled. Ask an admin to enable it.", phone: rawPhone };
  }

  await recordAttempt(phone, ip, true);
  await createSession(row.id);
  await db.update(schema.users).set({ lastLoginAt: new Date() }).where(eq(schema.users.id, row.id));
  await audit({ userId: row.id, system: "auth", action: "login" });

  if (row.mustChange) redirect("/account/password");

  const systems = systemsFor(row.isSuper ? ALL_PERMISSIONS : row.perms);
  if (!systems.length) {
    await destroySession();
    return { error: "Your role does not open any system yet. Ask an admin.", phone: rawPhone };
  }
  const next = safeNext(String(fd.get("next") || ""));
  const target = next && systemOfUrl(next) && systems.includes(systemOfUrl(next)!) ? next : homeFor({ systems });
  redirect(target);
}

export async function logout() {
  const u = await getUser();
  if (u) await audit({ userId: u.id, system: "auth", action: "logout" });
  await destroySession();
  redirect("/login");
}

export type PwState = { error?: string } | undefined;
const pwSchema = z
  .object({
    current: z.string().min(1, "Enter your current password"),
    next: z.string().min(8, "New password must be at least 8 characters"),
    confirm: z.string(),
  })
  .refine((v) => v.next === v.confirm, { message: "The two new passwords do not match", path: ["confirm"] })
  .refine((v) => v.next !== v.current, { message: "Pick a password different from the old one", path: ["next"] });

export async function changePassword(_: PwState, fd: FormData): Promise<PwState> {
  const user = await getUser();
  if (!user) redirect("/login");
  const parsed = pwSchema.safeParse({ current: String(fd.get("current") || "").trim(), next: String(fd.get("next") || ""), confirm: String(fd.get("confirm") || "") });
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const [row] = await db.select({ hash: schema.users.passwordHash }).from(schema.users).where(eq(schema.users.id, user.id));
  if (!(await verifyPassword(parsed.data.current, row.hash))) return { error: "Current password is wrong" };
  await db
    .update(schema.users)
    .set({ passwordHash: await hashPassword(parsed.data.next), mustChangePassword: false, updatedAt: new Date() })
    .where(eq(schema.users.id, user.id));
  await endOtherSessions(user.id);
  await audit({ userId: user.id, system: "auth", action: "password_changed" });
  redirect(homeFor(user));
}
