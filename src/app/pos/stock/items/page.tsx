import Link from "next/link";
import { and, asc, eq, ilike, type SQL } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireUser } from "@/lib/auth";
import { systemLink } from "@/lib/urls";
import { lkr } from "@/lib/money";
import { PageHead } from "@/components/AppShell";
import StockTabs from "../StockTabs";
import { ItemStatusSheet } from "../StockForms";
import Relabel from "../blank-labels/Relabel";

export const metadata = { title: "All pieces" };

const STATUS: Record<string, string> = { in_stock: "In stock", rented: "On rent", damaged: "Needs repair", lost: "Lost", retired: "Retired", sold: "Sold" };

export default async function ItemsPage({ searchParams }: { searchParams: Promise<{ q?: string; status?: string; part?: string }> }) {
  await requireUser({ system: "pos", permission: "pos.stock" });
  const sp = await searchParams;
  const where: SQL[] = [];
  if (sp.q) where.push(ilike(schema.costumeItems.code, `%${sp.q.trim().replace(/[%_]/g, "")}%`));
  if (sp.status && sp.status in STATUS) where.push(eq(schema.costumeItems.status, sp.status as (typeof schema.ITEM_STATUS)[number]));
  if (sp.part && /^[0-9a-f-]{36}$/.test(sp.part)) where.push(eq(schema.costumeItems.partId, sp.part));
  const rows = await db
    .select({ i: schema.costumeItems, part: schema.costumeParts.name, set: schema.costumeSets.name, branch: schema.branches.name })
    .from(schema.costumeItems)
    .innerJoin(schema.costumeParts, eq(schema.costumeItems.partId, schema.costumeParts.id))
    .leftJoin(schema.costumeSets, eq(schema.costumeParts.setId, schema.costumeSets.id))
    .leftJoin(schema.branches, eq(schema.costumeItems.branchId, schema.branches.id))
    .where(where.length ? and(...where) : undefined)
    .orderBy(asc(schema.costumeItems.code))
    .limit(500);
  const q = new URLSearchParams(Object.entries(sp).filter(([, v]) => v) as [string, string][]);

  return (
    <>
      <PageHead
        title="All pieces"
        sub={`${rows.length}${rows.length === 500 ? "+" : ""} pieces`}
        actions={rows.length > 0 && <Link className="btn ghost" href={`${systemLink("pos", "/stock/labels")}?${q}`}>Print these labels</Link>}
      />
      <StockTabs on="/stock/items" />
      <form className="filters glass" method="get">
        {sp.part && <input type="hidden" name="part" value={sp.part} />}
        <input className="input" name="q" defaultValue={sp.q} placeholder="Search or scan a QR code" style={{ height: 38, maxWidth: 280 }} autoFocus />
        <select className="input" name="status" defaultValue={sp.status ?? ""} style={{ height: 38, width: 180 }}>
          <option value="">Any status</option>
          {Object.entries(STATUS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
        <button className="btn sm">Filter</button>
        {(sp.q || sp.status || sp.part) && <Link className="btn ghost sm" href={systemLink("pos", "/stock/items")}>Clear</Link>}
      </form>
      <div className="card glass" style={{ padding: 6, overflowX: "auto" }}>
        <table className="tbl">
          <thead><tr><th>QR code</th><th>Piece</th><th>Status</th><th>Branch</th><th style={{ textAlign: "right" }}>Cost</th><th /></tr></thead>
          <tbody>
            {rows.length === 0 && <tr><td colSpan={6} style={{ color: "var(--muted)" }}>No pieces match.</td></tr>}
            {rows.map(({ i, part, set, branch }) => (
              <tr key={i.id}>
                <td><code>{i.code}</code></td>
                <td>{part}<div className="meta">{set ?? "Jewellery pool"}</div></td>
                <td><span className={`chip st-${i.status}`}>{STATUS[i.status]}</span>{i.note && <div className="meta">{i.note}</div>}</td>
                <td>{branch ?? "—"}</td>
                <td className="num">{lkr(i.costCents)}</td>
                <td style={{ textAlign: "right", whiteSpace: "nowrap" }}>{i.status !== "sold" && <Relabel id={i.id} code={i.code} />} <ItemStatusSheet id={i.id} code={i.code} status={i.status} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
