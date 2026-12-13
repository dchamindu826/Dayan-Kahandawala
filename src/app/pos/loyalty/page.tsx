import { asc } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireUser } from "@/lib/auth";
import { PageHead } from "@/components/AppShell";
import { ensurePosDefaults } from "@/lib/pos/server";
import { COND_LABEL, type Discount, type PointRule, type Tier } from "@/lib/pos/rules";
import { lkr } from "@/lib/money";
import { DiscountSheet, RulesForm, TierSheet } from "./LoyaltyForms";

export const metadata = { title: "Loyalty & discounts" };

export default async function LoyaltyPage() {
  await requireUser({ system: "pos", permission: "pos.loyalty" });
  await ensurePosDefaults();
  const [discounts, rules, tiers] = await Promise.all([
    db.select().from(schema.loyaltyDiscounts).orderBy(asc(schema.loyaltyDiscounts.sort)),
    db.select().from(schema.loyaltyRules),
    db.select().from(schema.loyaltyTiers).orderBy(asc(schema.loyaltyTiers.minPoints)),
  ]);
  const T = tiers as Tier[];
  return (
    <>
      <PageHead title="Loyalty & discounts" sub="Changes reach every counter right away" actions={<DiscountSheet tiers={T} />} />
      <div className="card glass" style={{ overflowX: "auto" }}>
        <h2>Discounts on bills</h2>
        <p className="meta" style={{ marginTop: -6 }}>Applied automatically when the customer qualifies. The cashier can turn one off, or apply one by hand (kept in the audit trail).</p>
        <table className="tbl">
          <thead><tr><th>Discount</th><th>Who gets it</th><th style={{ textAlign: "right" }}>Value</th><th>How often</th><th /><th /></tr></thead>
          <tbody>
            {discounts.map((d) => (
              <tr key={d.id} style={{ opacity: d.active ? 1 : 0.55 }}>
                <td><strong>{d.name}</strong></td>
                <td>{COND_LABEL[d.cond]}{d.cond === "TIER" ? `: ${T.find((t) => t.id === d.param)?.name ?? "?"}` : d.cond === "BIG" ? `: ${d.param}` : ""}</td>
                <td className="num">{d.kind === "PCT" ? `${d.value}%` : lkr(d.value)}</td>
                <td>{d.once ? "Once per customer" : "Every bill"}</td>
                <td><span className={`chip${d.active ? "" : " off"}`}>{d.active ? "On" : "Off"}</span></td>
                <td style={{ textAlign: "right" }}><DiscountSheet d={d as Discount} tiers={T} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="grid2">
        <div className="card glass">
          <h2>Points</h2>
          <RulesForm rules={rules as PointRule[]} />
        </div>
        <div className="card glass">
          <div style={{ display: "flex", alignItems: "center", marginBottom: 12 }}><h2 style={{ margin: 0, flex: 1 }}>Tiers</h2><TierSheet /></div>
          <table className="tbl">
            <tbody>
              {T.map((t) => (
                <tr key={t.id}>
                  <td><span className="tier">{t.name}</span></td>
                  <td>{t.minPoints}+ points<div className="meta">{t.benefit}</div></td>
                  <td style={{ textAlign: "right" }}><TierSheet t={t} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </>
  );
}
