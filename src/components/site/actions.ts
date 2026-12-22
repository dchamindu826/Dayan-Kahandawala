"use server";

import { createHash } from "node:crypto";
import { headers } from "next/headers";
import { and, asc, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { db, schema } from "@/db";
import { normalizePhone } from "@/lib/phone";
import { DAYS } from "@/lib/classes/rules";

/*
 * Actions the public website calls without a sign-in. They only read class names and
 * times, and only write class applications, with limits so the form cannot be flooded.
 */

export type FoundClass = { id: string; name: string; grade: string | null; when: string };

const time12 = (t: string) => {
  const [h, m] = t.split(":").map(Number);
  return `${((h + 11) % 12) + 1}:${String(m).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`;
};

export async function findClasses(branchId: string, grade: string): Promise<{ classes: FoundClass[]; exact: boolean } | { error: string }> {
  if (!z.string().uuid().safeParse(branchId).success) return { error: "Pick a branch" };
  const rows = await db
    .select({ id: schema.classes.id, name: schema.classes.name, grade: schema.classes.grade, day: schema.classes.dayOfWeek, start: schema.classes.startTime, end: schema.classes.endTime })
    .from(schema.classes)
    .where(and(eq(schema.classes.branchId, branchId), eq(schema.classes.active, true)))
    .orderBy(asc(schema.classes.dayOfWeek), asc(schema.classes.startTime));
  const list = rows.map((r) => ({ id: r.id, name: r.name, grade: r.grade, when: `${DAYS[r.day]}, ${time12(r.start)} – ${time12(r.end)}` }));
  const g = grade.trim().toLowerCase();
  const match = g ? list.filter((c) => !c.grade || c.grade.toLowerCase().includes(g) || c.name.toLowerCase().includes(g)) : list;
  return match.length ? { classes: match, exact: true } : { classes: list, exact: false };
}

export type ApplyResult = { ok?: boolean; error?: string } | undefined;

const applyIn = z.object({
  name: z.string().trim().min(2, "Enter the student's name").max(120),
  phone: z.string().trim().min(9, "Enter a contact number").max(20),
  age: z.coerce.number().int().min(2, "Enter a real age").max(99, "Enter a real age").optional().or(z.literal("").transform(() => undefined)),
  grade: z.string().trim().max(40).optional(),
  branchId: z.string().uuid("Pick a branch"),
  classId: z.string().uuid().optional().or(z.literal("").transform(() => undefined)),
  note: z.string().trim().max(500).optional(),
  // Hidden field: people never fill it, form robots usually do
  website: z.string().max(0).optional(),
});

export async function applyForClass(_: ApplyResult, fd: FormData): Promise<ApplyResult> {
  const p = applyIn.safeParse(Object.fromEntries(fd));
  if (!p.success) {
    if (p.error.issues.some((i) => i.path[0] === "website")) return { ok: true };
    return { error: p.error.issues[0].message };
  }
  const v = p.data;
  const phone = normalizePhone(v.phone);
  if (!phone) return { error: "Enter a valid mobile number, like 077 123 4567" };

  const h = await headers();
  const ip = (h.get("x-forwarded-for")?.split(",")[0] || h.get("x-real-ip") || "unknown").trim();
  const ipHash = createHash("sha256").update(`enquiry:${ip}`).digest("hex");
  const hourAgo = new Date(Date.now() - 3600e3);
  const dayAgo = new Date(Date.now() - 864e5);
  const [{ fromIp }] = (await db.execute<{ fromIp: number }>(sql`select count(*)::int as "fromIp" from enquiries where ip_hash = ${ipHash} and created_at > ${hourAgo}`)).rows;
  const [{ fromPhone }] = (await db.execute<{ fromPhone: number }>(sql`select count(*)::int as "fromPhone" from enquiries where phone = ${phone} and created_at > ${dayAgo}`)).rows;
  if (fromIp >= 8 || fromPhone >= 3) return { error: "We already have your application. The studio will call you soon." };

  const branch = await db.query.branches.findFirst({ where: eq(schema.branches.id, v.branchId) });
  if (!branch) return { error: "Pick a branch" };
  let className: string | null = null;
  if (v.classId) {
    const c = await db.query.classes.findFirst({ where: and(eq(schema.classes.id, v.classId), eq(schema.classes.branchId, v.branchId), eq(schema.classes.active, true)) });
    if (!c) return { error: "That class is not available. Pick another one." };
    className = `${c.name} · ${DAYS[c.dayOfWeek]} ${time12(c.startTime)}`;
  }
  await db.insert(schema.enquiries).values({
    name: v.name,
    phone,
    age: v.age ?? null,
    grade: v.grade || null,
    branchId: v.branchId,
    classId: v.classId ?? null,
    className,
    note: v.note || null,
    ipHash,
  });
  return { ok: true };
}
