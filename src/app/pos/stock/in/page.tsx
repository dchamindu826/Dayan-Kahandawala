import { asc, desc, eq, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireUser } from "@/lib/auth";
import { branchOptions } from "@/lib/ledger";
import { lkr } from "@/lib/money";
import { systemLink } from "@/lib/urls";
import { PageHead } from "@/components/AppShell";
import StockTabs from "../StockTabs";
import Link from "next/link";
import StockInForm from "./StockInForm";
import ScanInForm from "./ScanInForm";

export const metadata = { title: "Stock in" };

export default async function StockInPage({ searchParams }: { searchParams: Promise<{ set?: string; mode?: string }> }) {
  const user = await requireUser({ system: "pos", permission: "pos.stock" });
  const sp = await searchParams;
  const scan = sp.mode === "scan";
  const [cats, sets, parts, branches, batches] = await Promise.all([
    db.select().from(schema.costumeCategories).orderBy(asc(schema.costumeCategories.name)),
    db.select().from(schema.costumeSets).orderBy(asc(schema.costumeSets.code)),
    db.select().from(schema.costumeParts).orderBy(asc(schema.costumeParts.name)),
    branchOptions(user),
    db
      .select({ b: schema.stockBatches, by: schema.users.name, pieces: sql<number>`(select count(*)::int from costume_items i where i.batch_id = ${schema.stockBatches.id})` })
      .from(schema.stockBatches)
      .leftJoin(schema.users, eq(schema.stockBatches.createdBy, schema.users.id))
      .orderBy(desc(schema.stockBatches.createdAt))
      .limit(15),
  ]);
  const groups = [
    ...sets.map((s) => {
      const c = cats.find((x) => x.id === s.categoryId)!;
      return { id: s.id, label: `${c.name} · ${s.name}`, prefix: `${c.code}-${s.code}`, parts: parts.filter((p) => p.setId === s.id) };
    }),
    { id: "pool", label: "Jewellery pool", prefix: "JW", parts: parts.filter((p) => !p.setId) },
  ]
    .filter((g) => g.parts.length)
    .map((g) => ({ ...g, parts: g.parts.map((p) => ({ id: p.id, name: p.name, code: p.code, qtyPerSet: p.qtyPerSet, valueCents: p.valueCents, lastNo: p.lastNo })) }));

  return (
    <>
      <PageHead title="Stock in" sub={scan ? "Scan the blank labels already stuck on the pieces." : "New pieces get their own QR codes. Print the labels right after saving."} />
      <StockTabs on="/stock/in" />
      <div className="seg" role="tablist" aria-label="How to stock in" style={{ width: "fit-content", marginBottom: 14 }}>
        <Link href={systemLink("pos", "/stock/in")} className={scan ? "" : "on"}>Make new codes</Link>
        <Link href={systemLink("pos", "/stock/in?mode=scan")} className={scan ? "on" : ""}>Scan stuck labels</Link>
      </div>
      {groups.length === 0 ? (
        <div className="empty glass"><strong>Nothing to stock in yet</strong><p>Create a set and its pieces in the Stock hub first.</p></div>
      ) : scan ? (
        <ScanInForm
          groups={groups.map((g) => ({ id: g.id, label: g.label, parts: g.parts.map((p) => ({ id: p.id, name: p.name, valueCents: p.valueCents })) }))}
          branches={branches}
          itemsHref={systemLink("pos", "/stock/items")}
          labelsHref={systemLink("pos", "/stock/blank-labels")}
        />
      ) : (
        <StockInForm groups={groups} branches={branches} initialGroup={sp.set} labelsBase={systemLink("pos", "/stock/labels?batch=")} />
      )}
      {batches.length > 0 && (
        <div className="card glass" style={{ marginTop: 18, overflowX: "auto" }}>
          <h2>Recent stock in</h2>
          <table className="tbl">
            <thead><tr><th>When</th><th>Ref</th><th>Supplier</th><th style={{ textAlign: "right" }}>Pieces</th><th style={{ textAlign: "right" }}>Cost</th><th>By</th><th /></tr></thead>
            <tbody>
              {batches.map(({ b, by, pieces }) => (
                <tr key={b.id}>
                  <td style={{ whiteSpace: "nowrap" }}>{b.createdAt.toLocaleString("en-GB", { timeZone: "Asia/Colombo", dateStyle: "medium", timeStyle: "short" })}</td>
                  <td>{b.ref ?? "—"}</td>
                  <td>{b.supplier ?? "—"}</td>
                  <td className="num">{pieces}</td>
                  <td className="num">{lkr(b.totalCents)}</td>
                  <td>{by ?? "—"}</td>
                  <td style={{ textAlign: "right" }}><a className="btn ghost sm" href={systemLink("pos", `/stock/labels?batch=${b.id}`)}>Labels</a></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
