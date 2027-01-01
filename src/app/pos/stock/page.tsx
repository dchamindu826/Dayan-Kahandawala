import Link from "next/link";
import { asc, eq, inArray } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireUser } from "@/lib/auth";
import { branchScope } from "@/lib/ledger";
import { fullSets, partCounts } from "@/lib/pos/stock-queries";
import { lkr } from "@/lib/money";
import { systemLink } from "@/lib/urls";
import { Empty, PageHead } from "@/components/AppShell";
import StockTabs from "./StockTabs";
import { CategorySheet, DeleteStock, PartSheet, SetSheet } from "./StockForms";
import StockSearch from "./StockSearch";

export const metadata = { title: "Stock hub" };

export default async function StockHub({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const user = await requireUser({ system: "pos", permission: "pos.stock" });
  const q = ((await searchParams).q ?? "").trim().slice(0, 60);
  const scope = branchScope(user);
  const [allCats, allSets, allParts, counts, branches] = await Promise.all([
    db.select().from(schema.costumeCategories).orderBy(asc(schema.costumeCategories.name)),
    db.select().from(schema.costumeSets).orderBy(asc(schema.costumeSets.code)),
    db.select().from(schema.costumeParts).orderBy(asc(schema.costumeParts.name)),
    partCounts(),
    db.select({ id: schema.branches.id, name: schema.branches.name }).from(schema.branches).where(scope ? inArray(schema.branches.id, scope) : undefined).orderBy(asc(schema.branches.name)),
  ]);

  // Search: a scanned or typed code finds that piece; words filter categories, sets and pieces
  const Q = q.toUpperCase();
  const hit = (...vals: (string | null | undefined)[]) => vals.some((v) => v && v.toUpperCase().includes(Q));
  const found = q
    ? (
        await db
          .select({ id: schema.costumeItems.id, code: schema.costumeItems.code, status: schema.costumeItems.status, part: schema.costumeParts.name, partId: schema.costumeParts.id })
          .from(schema.costumeItems)
          .innerJoin(schema.costumeParts, eq(schema.costumeParts.id, schema.costumeItems.partId))
          .where(eq(schema.costumeItems.code, Q))
          .limit(1)
      )[0]
    : undefined;
  const label = q && !found && /^DK-\d+$/.test(Q) ? await db.query.qrLabels.findFirst({ where: eq(schema.qrLabels.code, Q) }) : undefined;
  const partHit = (p: (typeof allParts)[number]) => hit(p.name, p.code);
  const setHit = (s: (typeof allSets)[number]) => hit(s.name, s.code, s.description) || allParts.some((p) => p.setId === s.id && partHit(p));
  const cats = q ? allCats.filter((c) => hit(c.name, c.code) || allSets.some((s) => s.categoryId === c.id && setHit(s))) : allCats;
  const sets = q ? allSets.filter((s) => setHit(s) || allCats.some((c) => c.id === s.categoryId && hit(c.name, c.code))) : allSets;
  const parts = allParts;
  const pool = parts.filter((p) => !p.setId && (!q || partHit(p)));
  const catOpts = cats.map((c) => ({ id: c.id, name: c.name }));
  const sum = (ids: string[], k: "in_stock" | "rented" | "total") => ids.reduce((a, id) => a + (counts.get(id)?.[k] ?? 0), 0);

  return (
    <>
      <PageHead
        title="Stock hub"
        sub="Costume sets, their pieces, and the jewellery pool"
        actions={
          <>
            <CategorySheet />
            <SetSheet categories={catOpts} openBase={systemLink("pos", "/stock/sets/")} />
          </>
        }
      />
      <StockTabs on="/stock" />
      <StockSearch key={q} q={q} label={label && !label.itemId && !label.voidedAt ? label.code : null} branches={branches} />
      {found && (
        <div className="found-piece card glass">
          <span>Piece <code>{found.code}</code> is a <b>{found.part}</b> · {found.status.replace("_", " ")}</span>
          <Link className="btn ghost sm" href={systemLink("pos", `/stock/items?part=${found.partId}`)} style={{ marginLeft: "auto" }}>Open pieces</Link>
        </div>
      )}
      {q && !found && label && (label.itemId || label.voidedAt) && <p className="meta">{label.code} {label.voidedAt ? "was replaced by a new label and is no longer used." : "is on a piece."}</p>}
      {q && !found && !label && cats.length === 0 && pool.length === 0 && <Empty title={`Nothing matches “${q}”`}>Try a category, set or piece name, or scan a QR label.</Empty>}
      {!q && allCats.length === 0 && <Empty title="Start with a category">For example “Kandyan Female Costume” with code KAN. Then add its sets (SET A, SET B…) and the pieces of each set.</Empty>}
      {cats.map((c) => {
        const cs = sets.filter((s) => s.categoryId === c.id);
        return (
          <section key={c.id} style={{ marginBottom: 24 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 10, margin: "0 0 10px" }}>
              <h2 style={{ margin: 0, fontSize: 20 }}>{c.name}</h2>
              <span className="chip">{c.code}</span>
              <CategorySheet cat={c} />
              <DeleteStock kind="category" id={c.id} name={c.name} detail={cs.length ? `its ${cs.length} set${cs.length > 1 ? "s" : ""} and their piece types` : undefined} />
            </div>
            {cs.length === 0 ? (
              <p style={{ color: "var(--muted)", margin: 0 }}>No sets yet.</p>
            ) : (
              <div className="set-grid">
                {cs.map((s) => {
                  const ps = parts.filter((p) => p.setId === s.id);
                  const ids = ps.map((p) => p.id);
                  return (
                    <Link key={s.id} href={systemLink("pos", `/stock/sets/${s.id}`)} className="set-card glass">
                      {s.photoId ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={`/api/media/${s.photoId}`} alt="" />
                      ) : (
                        <div className="ph">{c.code}-{s.code}</div>
                      )}
                      <div className="body">
                        <strong>{s.name}</strong>
                        <small>{s.description || `${ps.length} piece types`}</small>
                        <div className="stats">
                          <span><b>{fullSets(ps, counts)}</b> full sets ready</span>
                          <span><b>{sum(ids, "in_stock")}</b> in</span>
                          <span><b>{sum(ids, "rented")}</b> out</span>
                        </div>
                      </div>
                    </Link>
                  );
                })}
              </div>
            )}
          </section>
        );
      })}

      {(!q || pool.length > 0) && (
      <section style={{ marginTop: 8 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10, margin: "0 0 10px" }}>
          <h2 style={{ margin: 0, fontSize: 20 }}>Jewellery pool</h2>
          <span className="chip">JW</span>
          <span style={{ color: "var(--muted)", fontSize: 13 }}>Pieces that go with any set</span>
          <span style={{ marginLeft: "auto" }}><PartSheet setId={null} jewellery branches={branches} /></span>
        </div>
        {pool.length === 0 ? (
          <p style={{ color: "var(--muted)", margin: 0 }}>No jewellery types yet.</p>
        ) : (
          <div className="card glass" style={{ padding: 6, overflowX: "auto" }}>
            <table className="tbl">
              <thead><tr><th>Jewellery</th><th>Code</th><th style={{ textAlign: "right" }}>In</th><th style={{ textAlign: "right" }}>Out</th><th style={{ textAlign: "right" }}>Total</th><th style={{ textAlign: "right" }}>Value</th><th style={{ textAlign: "right" }}>Rent/day</th><th /></tr></thead>
              <tbody>
                {pool.map((p) => (
                  <tr key={p.id}>
                    <td><strong>{p.name}</strong></td>
                    <td><code>JW-{p.code}</code></td>
                    <td className="num">{counts.get(p.id)?.in_stock ?? 0}</td>
                    <td className="num">{counts.get(p.id)?.rented ?? 0}</td>
                    <td className="num">{counts.get(p.id)?.total ?? 0}</td>
                    <td className="num">{lkr(p.valueCents)}</td>
                    <td className="num">{lkr(p.rentPerDayCents)}</td>
                    <td style={{ textAlign: "right", whiteSpace: "nowrap" }}>
                      <PartSheet part={p} setId={null} jewellery />{" "}
                      <DeleteStock kind="part" id={p.id} name={p.name} />{" "}
                      <Link className="btn ghost sm" href={systemLink("pos", `/stock/items?part=${p.id}`)}>Pieces</Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
      )}
    </>
  );
}
