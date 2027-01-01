import Link from "next/link";
import { headers } from "next/headers";
import { and, asc, desc, eq, inArray, isNull, or, sql, type SQL } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireUser } from "@/lib/auth";
import { classBranchScope } from "@/lib/classes/server";
import { formTokenInfo } from "@/lib/classes/registrations-server";
import { systemLink } from "@/lib/urls";
import { PageHead } from "@/components/AppShell";
import RegTable from "./RegTable";
import { ImportSheet, FormLinkSheet } from "./RegForms";
import "./registrations.css";

export const metadata = { title: "Registrations" };

const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

export default async function RegistrationsPage({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const user = await requireUser({ system: "classes", permission: "classes.people" });
  const sp = await searchParams;
  const tab = sp.tab === "saved" || sp.tab === "dismissed" ? sp.tab : "new";
  const scope = classBranchScope(user);
  const where: SQL[] = [eq(schema.registrations.status, tab)];
  // Form answers have no branch until someone picks one, so everyone at the desk sees them
  if (scope) where.push(or(isNull(schema.registrations.branchId), inArray(schema.registrations.branchId, scope))!);

  const [rows, counts, branches, classes, link] = await Promise.all([
    db
      .select({ r: schema.registrations, code: schema.students.code })
      .from(schema.registrations)
      .leftJoin(schema.students, eq(schema.students.id, schema.registrations.studentId))
      .where(and(...where))
      .orderBy(sql`${schema.registrations.submittedAt} desc nulls last`, desc(schema.registrations.createdAt))
      .limit(300),
    db.select({ status: schema.registrations.status, n: sql<number>`count(*)::int` }).from(schema.registrations).groupBy(schema.registrations.status),
    db.select({ id: schema.branches.id, name: schema.branches.name }).from(schema.branches).where(and(eq(schema.branches.hasClasses, true), scope ? inArray(schema.branches.id, scope) : undefined)).orderBy(asc(schema.branches.name)),
    db.select({ id: schema.classes.id, name: schema.classes.name, branchId: schema.classes.branchId, day: schema.classes.dayOfWeek, start: schema.classes.startTime }).from(schema.classes).where(eq(schema.classes.active, true)).orderBy(asc(schema.classes.dayOfWeek), asc(schema.classes.startTime)),
    formTokenInfo(),
  ]);

  // Someone already a student with the same phone number: flagged so they are not added twice
  const tels = new Set<string>();
  const last9 = (v?: string) => (v ?? "").replace(/\D/g, "").slice(-9);
  rows.forEach(({ r }) => ["whatsapp", "phone", "parentPhone"].forEach((k) => last9(r.data[k]).length === 9 && tels.add(last9(r.data[k]))));
  const dupes = new Map<string, string>();
  if (tab === "new" && tels.size) {
    const list = [...tels];
    const found = await db.execute<{ code: string; name: string; tel: string }>(sql`
      select s.code, s.name, t.tel from students s
      cross join lateral (values (right(regexp_replace(coalesce(s.parent_phone, ''), '\\D', '', 'g'), 9)), (right(regexp_replace(coalesce(s.phone, ''), '\\D', '', 'g'), 9)), (right(regexp_replace(coalesce(s.whatsapp, ''), '\\D', '', 'g'), 9))) as t(tel)
      where t.tel in ${list}`);
    found.rows.forEach((f) => dupes.set(f.tel, `${f.name} (${f.code})`));
  }
  const n = (s: string) => counts.find((c) => c.status === s)?.n ?? 0;
  const base = systemLink("classes", "/registrations");
  // The address the Google script posts to: this site as the browser sees it
  const h = await headers();
  const host = (h.get("x-forwarded-host") ?? h.get("host") ?? "").split(",")[0].trim();
  const proto = (h.get("x-forwarded-proto") ?? (host.startsWith("localhost") ? "http" : "https")).split(",")[0].trim();
  const endpoint = `${proto}://${host}/api/registrations/form`;

  return (
    <>
      <PageHead
        title="Registrations"
        sub={tab === "new" ? `${n("new")} waiting. Check the details, pick the branch and class, then add them as students.` : tab === "saved" ? "Already added as students" : "Moved out of the inbox"}
        actions={
          <>
            <ImportSheet branches={branches} />
            {user.permissions.includes("classes.settings") && <FormLinkSheet connectedAt={link?.at ?? null} endpoint={endpoint} />}
          </>
        }
      />
      <div className="tabs2">
        <Link href={base} className={tab === "new" ? "on" : ""}>Inbox ({n("new")})</Link>
        <Link href={`${base}?tab=saved`} className={tab === "saved" ? "on" : ""}>Added as students ({n("saved")})</Link>
        <Link href={`${base}?tab=dismissed`} className={tab === "dismissed" ? "on" : ""}>Moved out ({n("dismissed")})</Link>
      </div>
      <RegTable
        key={tab}
        tab={tab}
        branches={branches}
        classes={classes.map((c) => ({ id: c.id, branchId: c.branchId, name: `${DAYS[c.day]} ${c.start} · ${c.name}` }))}
        rows={rows.map(({ r, code }) => ({
          id: r.id,
          source: r.source,
          data: r.data,
          raw: r.raw,
          branchId: r.branchId ?? (branches.length === 1 ? branches[0].id : null),
          classId: r.classId,
          code,
          dupe: ["whatsapp", "phone", "parentPhone"].map((k) => dupes.get(last9(r.data[k]))).find(Boolean) ?? null,
          when: (r.submittedAt ?? r.createdAt).toLocaleDateString("en-GB", { timeZone: "Asia/Colombo", day: "numeric", month: "short", year: "numeric" }),
        }))}
      />
    </>
  );
}
