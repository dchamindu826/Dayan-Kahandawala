import { and, asc, eq, ilike, inArray, type SQL } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireUser } from "@/lib/auth";
import QR from "@/components/QR";
import PrintButton from "@/components/PrintButton";
import "./labels.css";

export const metadata = { title: "QR labels" };

/** 80 mm thermal-printer labels: one label per piece, cut line between them. */
export default async function LabelsPage({ searchParams }: { searchParams: Promise<{ batch?: string; part?: string; q?: string; status?: string; ids?: string }> }) {
  await requireUser({ system: "pos", permission: "pos.stock" });
  const sp = await searchParams;
  const uuid = /^[0-9a-f-]{36}$/;
  const where: SQL[] = [];
  if (sp.batch && uuid.test(sp.batch)) where.push(eq(schema.costumeItems.batchId, sp.batch));
  if (sp.part && uuid.test(sp.part)) where.push(eq(schema.costumeItems.partId, sp.part));
  if (sp.q) where.push(ilike(schema.costumeItems.code, `%${sp.q.trim().replace(/[%_]/g, "")}%`));
  if (sp.status && (schema.ITEM_STATUS as readonly string[]).includes(sp.status)) where.push(eq(schema.costumeItems.status, sp.status as (typeof schema.ITEM_STATUS)[number]));
  if (sp.ids) where.push(inArray(schema.costumeItems.id, sp.ids.split(",").filter((x) => uuid.test(x))));
  const rows = where.length
    ? await db
        .select({ code: schema.costumeItems.code, part: schema.costumeParts.name, set: schema.costumeSets.name, cat: schema.costumeCategories.name })
        .from(schema.costumeItems)
        .innerJoin(schema.costumeParts, eq(schema.costumeItems.partId, schema.costumeParts.id))
        .leftJoin(schema.costumeSets, eq(schema.costumeParts.setId, schema.costumeSets.id))
        .leftJoin(schema.costumeCategories, eq(schema.costumeSets.categoryId, schema.costumeCategories.id))
        .where(and(...where))
        .orderBy(asc(schema.costumeItems.code))
        .limit(1000)
    : [];

  return (
    <>
      <div className="no-print" style={{ display: "flex", gap: 10, alignItems: "center", marginBottom: 16, flexWrap: "wrap" }}>
        <h1 style={{ margin: 0, fontSize: 26 }}>QR labels</h1>
        <span className="chip">{rows.length} labels</span>
        <span style={{ color: "var(--muted)", fontSize: 13 }}>80 mm roll · stick one on each piece</span>
        <span style={{ marginLeft: "auto" }}><PrintButton label="Print labels" /></span>
      </div>
      <div className="labels">
        {rows.map((r) => (
          <div key={r.code} className="label">
            <QR text={r.code} size={110} />
            <div className="txt">
              <div className="brand">DAYAN KAHANDAWALA</div>
              <div className="code">{r.code}</div>
              <div className="name">{r.part}</div>
              <div className="set">{r.set ? `${r.cat} · ${r.set}` : "Jewellery"}</div>
            </div>
          </div>
        ))}
      </div>
    </>
  );
}
