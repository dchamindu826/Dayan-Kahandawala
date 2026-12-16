import { asc } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireUser } from "@/lib/auth";
import { lkr } from "@/lib/money";
import { PageHead } from "@/components/AppShell";
import StockTabs from "../StockTabs";
import { ProductSheet, ProductStockSheet } from "./ProductForms";

export const metadata = { title: "Sale products" };

export default async function ProductsPage() {
  await requireUser({ system: "pos", permission: "pos.stock" });
  const rows = await db.select().from(schema.products).orderBy(asc(schema.products.name));
  const low = rows.filter((p) => p.active && p.stockQty <= p.lowAt).length;
  const value = rows.reduce((a, p) => a + Math.max(0, p.stockQty) * p.costCents, 0);
  return (
    <>
      <PageHead title="Sale products" sub={`${rows.length} products${low ? ` · ${low} running low` : ""}${value ? ` · stock cost ${lkr(value)}` : ""}`} actions={<ProductSheet />} />
      <StockTabs on="/stock/products" />
      <div className="card glass" style={{ padding: 6, overflowX: "auto" }}>
        <table className="tbl">
          <thead><tr><th>Code</th><th>Product</th><th style={{ textAlign: "right" }}>Price</th><th style={{ textAlign: "right" }}>In stock</th><th /></tr></thead>
          <tbody>
            {rows.length === 0 && <tr><td colSpan={5} style={{ color: "var(--muted)" }}>No sale products yet. Add things you only sell, like bells, make-up or flowers. Costume pieces from the rent stock can be sold on the Sell page without adding them here.</td></tr>}
            {rows.map((p) => (
              <tr key={p.id} style={p.active ? undefined : { opacity: 0.55 }}>
                <td><code>{p.code}</code></td>
                <td>{p.name}<div className="meta">{p.active ? (p.note ?? "") : "Hidden from the counter"}</div></td>
                <td className="num">{lkr(p.priceCents)}</td>
                <td className="num">{p.stockQty <= p.lowAt && p.active ? <span className="badge late">{p.stockQty}</span> : p.stockQty}</td>
                <td style={{ textAlign: "right", whiteSpace: "nowrap" }}><ProductStockSheet p={p} /> <ProductSheet p={p} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
