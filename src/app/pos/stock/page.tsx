import Link from "next/link";
import { asc, isNull } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireUser } from "@/lib/auth";
import { fullSets, partCounts } from "@/lib/pos/stock-queries";
import { lkr } from "@/lib/money";
import { systemLink } from "@/lib/urls";
import { Empty, PageHead } from "@/components/AppShell";
import StockTabs from "./StockTabs";
import { CategorySheet, PartSheet, SetSheet } from "./StockForms";

export const metadata = { title: "Stock hub" };

export default async function StockHub() {
  await requireUser({ system: "pos", permission: "pos.stock" });
  const [cats, sets, parts, counts] = await Promise.all([
    db.select().from(schema.costumeCategories).orderBy(asc(schema.costumeCategories.name)),
    db.select().from(schema.costumeSets).orderBy(asc(schema.costumeSets.code)),
    db.select().from(schema.costumeParts).orderBy(asc(schema.costumeParts.name)),
    partCounts(),
  ]);
  const pool = parts.filter((p) => !p.setId);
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
      {cats.length === 0 && <Empty title="Start with a category">For example “Kandyan Female Costume” with code KAN. Then add its sets (SET A, SET B…) and the pieces of each set.</Empty>}
      {cats.map((c) => {
        const cs = sets.filter((s) => s.categoryId === c.id);
        return (
          <section key={c.id} style={{ marginBottom: 24 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 10, margin: "0 0 10px" }}>
              <h2 style={{ margin: 0, fontSize: 20 }}>{c.name}</h2>
              <span className="chip">{c.code}</span>
              <CategorySheet cat={c} />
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

      <section style={{ marginTop: 8 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10, margin: "0 0 10px" }}>
          <h2 style={{ margin: 0, fontSize: 20 }}>Jewellery pool</h2>
          <span className="chip">JW</span>
          <span style={{ color: "var(--muted)", fontSize: 13 }}>Pieces that go with any set</span>
          <span style={{ marginLeft: "auto" }}><PartSheet setId={null} jewellery /></span>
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
                      <Link className="btn ghost sm" href={systemLink("pos", `/stock/items?part=${p.id}`)}>Pieces</Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </>
  );
}
