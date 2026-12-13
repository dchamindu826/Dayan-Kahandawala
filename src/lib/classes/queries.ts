import "server-only";
import { and, asc, eq, inArray, type SQL } from "drizzle-orm";
import { db, schema } from "@/db";
import type { SessionUser } from "@/lib/auth";
import { classBranchScope } from "./server";

/** A teacher who signs in sees only their own classes (unless they also manage settings). */
export async function ownTeacherId(user: SessionUser): Promise<string | null> {
  if (user.isSuperAdmin || user.permissions.includes("classes.settings")) return null;
  const t = await db.query.teachers.findFirst({ where: eq(schema.teachers.userId, user.id) });
  return t?.id ?? null;
}

export async function classBranches(user: SessionUser) {
  const scope = classBranchScope(user);
  const rows = await db.select({ id: schema.branches.id, name: schema.branches.name, hasClasses: schema.branches.hasClasses }).from(schema.branches).orderBy(asc(schema.branches.name));
  return rows.filter((b) => b.hasClasses && (!scope || scope.includes(b.id)));
}

/** Classes this user can see, optionally one branch, with teacher name. */
export async function classesFor(user: SessionUser, opts: { branchId?: string | null; activeOnly?: boolean } = {}) {
  const scope = classBranchScope(user);
  const own = await ownTeacherId(user);
  const where: SQL[] = [];
  if (scope) where.push(inArray(schema.classes.branchId, scope));
  if (opts.branchId) where.push(eq(schema.classes.branchId, opts.branchId));
  if (own) where.push(eq(schema.classes.teacherId, own));
  if (opts.activeOnly) where.push(eq(schema.classes.active, true));
  return db
    .select({ c: schema.classes, teacher: schema.teachers.name, branch: schema.branches.name })
    .from(schema.classes)
    .leftJoin(schema.teachers, eq(schema.classes.teacherId, schema.teachers.id))
    .innerJoin(schema.branches, eq(schema.classes.branchId, schema.branches.id))
    .where(where.length ? and(...where) : undefined)
    .orderBy(asc(schema.classes.dayOfWeek), asc(schema.classes.startTime));
}

/** ?branch= when allowed, else the only branch, else all. */
export function pickBranch(branches: { id: string }[], wanted?: string) {
  if (wanted && branches.some((b) => b.id === wanted)) return wanted;
  return branches.length === 1 ? branches[0].id : null;
}
