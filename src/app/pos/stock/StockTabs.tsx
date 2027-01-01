import Link from "next/link";
import { systemLink } from "@/lib/urls";

const TABS = [
  ["/stock", "Costumes & jewellery"],
  ["/stock/in", "Stock in"],
  ["/stock/items", "All pieces"],
  ["/stock/products", "Sale products"],
  ["/stock/blank-labels", "Blank QR labels"],
] as const;

export default function StockTabs({ on }: { on: (typeof TABS)[number][0] }) {
  return (
    <div className="seg" style={{ marginBottom: 16, width: "fit-content" }}>
      {TABS.map(([href, label]) => (
        <Link key={href} href={systemLink("pos", href)} className={on === href ? "on" : ""} style={{ display: "inline-flex", alignItems: "center", height: 32, padding: "0 12px", borderRadius: 9, fontWeight: 600, fontSize: 13, textDecoration: "none", color: on === href ? "var(--brand)" : "var(--muted)", background: on === href ? "var(--card)" : "transparent" }}>
          {label}
        </Link>
      ))}
    </div>
  );
}
