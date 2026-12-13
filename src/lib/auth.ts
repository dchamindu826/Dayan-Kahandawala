import "server-only";
import { cache } from "react";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { createHash, randomBytes } from "node:crypto";
import bcrypt from "bcryptjs";
import { and, eq, gt, ne, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { ALL_PERMISSIONS, systemsFor, type SystemKey } from "./permissions";
import { loginUrl, systemHome } from "./urls";

export const SESSION_COOKIE = "dk_session";
// Counter devices stay signed in for a month; signing out or a password reset ends it
const SESSION_DAYS = 30;

const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");

export const hashPassword = (pw: string) => bcrypt.hash(pw, 12);
export const verifyPassword = (pw: string, hash: string) => bcrypt.compare(pw, hash);

export async function clientInfo() {
  const h = await headers();
  return {
    ip: (h.get("x-forwarded-for")?.split(",")[0] || h.get("x-real-ip") || "").trim().slice(0, 64) || null,
    userAgent: h.get("user-agent")?.slice(0, 300) || null,
  };
}

/** Cookie is shared by every subdomain in production (COOKIE_DOMAIN=.dayankahandawaladance.com). */
function cookieOptions(expires: Date) {
  return {
    httpOnly: true,
    sameSite: "lax" as const,
    secure: process.env.NODE_ENV === "production",
    path: "/",
    expires,
    ...(process.env.COOKIE_DOMAIN ? { domain: process.env.COOKIE_DOMAIN } : {}),
  };
}

export async function createSession(userId: string) {
  const token = randomBytes(32).toString("base64url");
  const expiresAt = new Date(Date.now() + SESSION_DAYS * 864e5);
  const { ip, userAgent } = await clientInfo();
  await db.insert(schema.sessions).values({ id: sha256(token), userId, expiresAt, ip, userAgent });
  (await cookies()).set(SESSION_COOKIE, token, cookieOptions(expiresAt));
}

/** After a password change: end every other session of this user, keep the current one. */
export async function endOtherSessions(userId: string) {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  const keep = token ? sha256(token) : "";
  await db.delete(schema.sessions).where(and(eq(schema.sessions.userId, userId), ne(schema.sessions.id, keep)));
}

export async function destroySession() {
  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE)?.value;
  if (token) await db.delete(schema.sessions).where(eq(schema.sessions.id, sha256(token)));
  jar.set(SESSION_COOKIE, "", cookieOptions(new Date(0)));
}

export type SessionUser = {
  id: string;
  name: string;
  phone: string;
  roleId: string;
  roleName: string;
  isSuperAdmin: boolean;
  permissions: string[];
  systems: SystemKey[];
  branchIds: string[];
  mustChangePassword: boolean;
};

/** Current user, or null. Cached for one request. */
export const getUser = cache(async (): Promise<SessionUser | null> => {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!token) return null;
  const rows = await db
    .select({
      id: schema.users.id,
      name: schema.users.name,
      phone: schema.users.phone,
      active: schema.users.active,
      mustChangePassword: schema.users.mustChangePassword,
      roleId: schema.roles.id,
      roleName: schema.roles.name,
      isSuperAdmin: schema.roles.isSuperAdmin,
      permissions: schema.roles.permissions,
    })
    .from(schema.sessions)
    .innerJoin(schema.users, eq(schema.sessions.userId, schema.users.id))
    .innerJoin(schema.roles, eq(schema.users.roleId, schema.roles.id))
    .where(and(eq(schema.sessions.id, sha256(token)), gt(schema.sessions.expiresAt, new Date())))
    .limit(1);
  const r = rows[0];
  if (!r || !r.active) return null;
  const permissions = r.isSuperAdmin ? ALL_PERMISSIONS : r.permissions;
  const branchRows = await db
    .select({ id: schema.userBranches.branchId })
    .from(schema.userBranches)
    .where(eq(schema.userBranches.userId, r.id));
  return {
    id: r.id,
    name: r.name,
    phone: r.phone,
    roleId: r.roleId,
    roleName: r.roleName,
    isSuperAdmin: r.isSuperAdmin,
    permissions,
    systems: systemsFor(permissions),
    branchIds: branchRows.map((b) => b.id),
    mustChangePassword: r.mustChangePassword,
  };
});

/** Use at the top of every protected layout / page / action. */
export async function requireUser(opts: { system?: SystemKey; permission?: string } = {}): Promise<SessionUser> {
  const user = await getUser();
  if (!user) redirect(loginUrl());
  if (user.mustChangePassword) redirect("/account/password");
  if (opts.system && !user.systems.includes(opts.system)) redirect(user.systems[0] ? systemHome(user.systems[0]) : "/login?error=no-access");
  if (opts.permission && !user.permissions.includes(opts.permission)) redirect("/forbidden");
  return user;
}

/** For server actions: throws instead of redirecting. */
export async function assertPermission(permission: string): Promise<SessionUser> {
  const user = await getUser();
  if (!user || user.mustChangePassword || !user.permissions.includes(permission)) throw new Error("You do not have permission to do this.");
  return user;
}

/** Where to send a user right after login. */
/**
 * Where a user lands after signing in, decided by their role (no picker):
 * anyone with an Admin permission opens the Admin panel, then the POS, then the Class dashboard.
 * The sidebar links to the other systems they can open.
 */
export function homeSystem(user: Pick<SessionUser, "systems">): SystemKey | null {
  for (const s of ["admin", "pos", "classes"] as const) if (user.systems.includes(s)) return s;
  return null;
}

export function homeFor(user: Pick<SessionUser, "systems">): string {
  const s = homeSystem(user);
  return s ? systemHome(s) : "/login";
}

// ---------- login rate limit ----------
const WINDOW_MIN = 15;
export async function tooManyAttempts(phone: string, ip: string | null) {
  const since = new Date(Date.now() - WINDOW_MIN * 60e3);
  const [{ n }] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(schema.loginAttempts)
    .where(and(eq(schema.loginAttempts.phone, phone), eq(schema.loginAttempts.success, false), gt(schema.loginAttempts.at, since)));
  if (n >= 5) return true;
  if (ip) {
    const [{ m }] = await db
      .select({ m: sql<number>`count(*)::int` })
      .from(schema.loginAttempts)
      .where(and(eq(schema.loginAttempts.ip, ip), eq(schema.loginAttempts.success, false), gt(schema.loginAttempts.at, since)));
    if (m >= 20) return true;
  }
  return false;
}

export async function recordAttempt(phone: string, ip: string | null, success: boolean) {
  await db.insert(schema.loginAttempts).values({ phone, ip, success });
}

// ---------- audit ----------
export async function audit(entry: {
  userId?: string | null;
  system: "auth" | "admin" | "pos" | "classes";
  action: string;
  entity?: string;
  entityId?: string;
  branchId?: string | null;
  details?: Record<string, unknown>;
}) {
  await db.insert(schema.auditLog).values({ ...entry, userId: entry.userId ?? null, branchId: entry.branchId ?? null });
}
