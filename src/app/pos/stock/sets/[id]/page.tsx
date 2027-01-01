import Link from "next/link";
import { notFound } from "next/navigation";
import { asc, eq, inArray } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireUser } from "@/lib/auth";
import { branchScope } from "@/lib/ledger";
import { fullSets, partCounts } from "@/lib/pos/stock-queries";
import { lkr } from "@/lib/money";
import { systemLink } from "@/lib/urls";
import { PageHead } from "@/components/AppShell";
import { DeleteStock, PartSheet, SetSheet } from "../../StockForms";

export default async function SetPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser({ system: "pos", permission: "pos.stock" });
  const scope = branchScope(user);
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const set = await db.query.costumeSets.findFirst({ where: eq(schema.costumeSets.id, id) });
  if (!set) notFound();
  const [cat, cats, parts, counts, branches] = await Promise.all([
    db.query.costumeCategories.findFirst({ where: eq(schema.costumeCategories.id, set.categoryId) }),
    db.select({ id: schema.costumeCategories.id, name: schema.costumeCategories.name }).from(schema.costumeCategories),
    db.select().from(schema.costumeParts).where(eq(schema.costumeParts.setId, id)).orderBy(asc(schema.costumeParts.name)),
    partCounts(),
    db.select({ id: schema.branches.id, name: schema.branches.name }).from(schema.branches).where(scope ? inArray(schema.branches.id, scope) : undefined).orderBy(asc(schema.branches.name)),
  ]);

  return (
    <>
      <p style={{ margin: "0 0 6px" }}><Link href={systemLink("pos", "/stock")} style={{ color: "var(--brand)" }}>← Stock hub</Link></p>
      <PageHead
        title={`${cat?.name} · ${set.name}`}
        sub={set.description ?? `${cat?.code}-${set.code}`}
        actions={
          <>
            <SetSheet set={set} categories={cats} />
            <Link className="btn ghost" href={systemLink("pos", `/stock/in?set=${id}`)}>Stock in</Link>
            <PartSheet setId={id} branches={branches} />
            <DeleteStock kind="set" id={id} name={set.name} after={systemLink("pos", "/stock")} detail={parts.length ? `its ${parts.length} piece type${parts.length > 1 ? "s" : ""}` : undefined} />
          </>
        }
      />
      <div className="set-head">
        {set.photoId ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={`/api/media/${set.photoId}`} alt={set.name} className="set-photo glass" />
        ) : (
          <div className="set-photo ph glass">No photo</div>
        )}
        <div className="tiles" style={{ flex: 1, alignContent: "start" }}>
          <div className="tile glass"><span>Full sets ready to issue</span><strong>{fullSets(parts, counts)}</strong><small>The piece with the fewest in stock decides</small></div>
          <div className="tile glass"><span>Pieces in</span><strong>{parts.reduce((a, p) => a + (counts.get(p.id)?.in_stock ?? 0), 0)}</strong></div>
          <div className="tile glass"><span>Pieces out on rent</span><strong>{parts.reduce((a, p) => a + (counts.get(p.id)?.rented ?? 0), 0)}</strong></div>
          <div className="tile glass"><span>Needs repair / lost</span><strong>{parts.reduce((a, p) => a + (counts.get(p.id)?.damaged ?? 0) + (counts.get(p.id)?.lost ?? 0), 0)}</strong></div>
        </div>
      </div>
      {parts.length === 0 ? (
        <div className="empty glass"><strong>No pieces yet</strong><p>Add each piece of this costume (crown, blouse, saree drape…). Then use Stock in to make QR codes.</p></div>
      ) : (
        <div className="card glass" style={{ padding: 6, overflowX: "auto" }}>
          <table className="tbl">
            <thead><tr><th>Piece</th><th>Code</th><th style={{ textAlign: "right" }}>Per set</th><th style={{ textAlign: "right" }}>In</th><th style={{ textAlign: "right" }}>Out</th><th style={{ textAlign: "right" }}>Repair</th><th style={{ textAlign: "right" }}>Value</th><th style={{ textAlign: "right" }}>Rent/day</th><th /></tr></thead>
            <tbody>
              {parts.map((p) => {
                const c = counts.get(p.id);
                return (
                  <tr key={p.id}>
                    <td style={{ display: "flex", alignItems: "center", gap: 10 }}>
                      {p.photoId ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={`/api/media/${p.photoId}`} alt="" className="th" />
                      ) : (
                        <span className="th ph" />
                      )}
                      <span><strong>{p.name}</strong><div className="meta">{p.kind === "jewellery" ? "Jewellery" : "Costume"}</div></span>
                    </td>
                    <td><code>{cat?.code}-{set.code}-{p.code}</code></td>
                    <td className="num">{p.qtyPerSet}</td>
                    <td className="num">{c?.in_stock ?? 0}</td>
                    <td className="num">{c?.rented ?? 0}</td>
                    <td className="num">{c?.damaged ?? 0}</td>
                    <td className="num">{lkr(p.valueCents)}</td>
                    <td className="num">{lkr(p.rentPerDayCents)}</td>
                    <td style={{ textAlign: "right", whiteSpace: "nowrap" }}>
                      <PartSheet part={p} setId={id} />{" "}
                      <DeleteStock kind="part" id={p.id} name={p.name} />{" "}
                      <Link className="btn ghost sm" href={systemLink("pos", `/stock/items?part=${p.id}`)}>Pieces</Link>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
