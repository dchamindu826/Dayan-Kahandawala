import Link from "next/link";
import { and, desc, gte, inArray, lte, type SQL } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireUser } from "@/lib/auth";
import { branchScope } from "@/lib/ledger";
import { lkr, METHOD_LABEL, shift, todayLK } from "@/lib/money";
import { PageHead } from "@/components/AppShell";
import { systemLink } from "@/lib/urls";
import VoidSale from "./VoidSale";

export const metadata = { title: "Sales" };

const day = /^\d{4}-\d{2}-\d{2}$/;

export default async function SalesPage({ searchParams }: { searchParams: Promise<{ from?: string; to?: string }> }) {
  const user = await requireUser({ system: "pos", permission: "pos.sell" });
  const canVoid = user.permissions.includes("pos.stock");
  const sp = await searchParams;
  const to = sp.to && day.test(sp.to) ? sp.to : todayLK();
  const from = sp.from && day.test(sp.from) ? sp.from : shift(to, { days: -6 });
  const where: SQL[] = [gte(schema.sales.soldAt, new Date(`${from}T00:00:00+05:30`)), lte(schema.sales.soldAt, new Date(`${to}T23:59:59.999+05:30`))];
  const scope = branchScope(user);
  if (scope) where.push(inArray(schema.sales.branchId, scope));
  const sales = await db.select().from(schema.sales).where(and(...where)).orderBy(desc(schema.sales.soldAt)).limit(500);
  const lines = sales.length ? await db.select().from(schema.saleLines).where(inArray(schema.saleLines.saleId, sales.map((s) => s.id))) : [];
  const live = sales.filter((s) => !s.voidedAt);
  const total = live.reduce((a, s) => a + s.totalCents, 0);
  const fmt = (d: Date) => d.toLocaleString("en-LK", { timeZone: "Asia/Colombo", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });

  return (
    <>
      <PageHead title="Sales" sub={`${live.length} sale${live.length === 1 ? "" : "s"} · ${lkr(total)}`} actions={<Link className="btn" href={systemLink("pos", "/sell")}>New sale</Link>} />
      <form className="filters glass" method="get">
        <label className="field" style={{ margin: 0 }}><span>From</span><input className="input" type="date" name="from" defaultValue={from} style={{ height: 38 }} /></label>
        <label className="field" style={{ margin: 0 }}><span>To</span><input className="input" type="date" name="to" defaultValue={to} style={{ height: 38 }} /></label>
        <button className="btn sm" style={{ alignSelf: "end" }}>Show</button>
      </form>
      <div className="card glass" style={{ padding: 6, overflowX: "auto" }}>
        <table className="tbl">
          <thead><tr><th>Sale</th><th>Items</th><th>Buyer</th><th style={{ textAlign: "right" }}>Total</th><th /></tr></thead>
          <tbody>
            {sales.length === 0 && <tr><td colSpan={5} style={{ color: "var(--muted)" }}>No sales in these dates.</td></tr>}
            {sales.map((s) => (
              <tr key={s.id} style={s.voidedAt ? { opacity: 0.55 } : undefined}>
                <td><code>{s.code}</code><div className="meta">{fmt(s.soldAt)} · {METHOD_LABEL[s.method]}</div></td>
                <td>
                  {lines.filter((l) => l.saleId === s.id).map((l) => <div key={l.id}>{l.qty > 1 ? `${l.qty} × ` : ""}{l.description}</div>)}
                  {s.syncIssue && <div className="meta" style={{ color: "var(--bad-ink)" }}>{s.syncIssue}</div>}
                  {s.voidedAt && <div className="meta">Cancelled: {s.voidReason}</div>}
                </td>
                <td>{s.buyerName ?? "Walk-in"}{s.buyerPhone && <div className="meta">{s.buyerPhone}</div>}</td>
                <td className="num">{lkr(s.totalCents)}{s.discountCents > 0 && <div className="meta">less {lkr(s.discountCents)}</div>}</td>
                <td style={{ textAlign: "right" }}>{canVoid && !s.voidedAt && <VoidSale id={s.id} code={s.code} />}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
