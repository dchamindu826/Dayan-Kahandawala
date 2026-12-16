import Overview from "@/components/pos/Overview";
import { requireUser } from "@/lib/auth";
import { systemLink } from "@/lib/urls";

export const metadata = { title: "Costume POS" };

export default async function PosHome() {
  const user = await requireUser({ system: "pos" });
  const has = (p: string) => user.permissions.includes(p);
  return (
    <Overview
      can={{ out: has("pos.punch_out"), in: has("pos.punch_in"), stock: has("pos.stock"), customers: has("pos.customers"), sell: has("pos.sell") }}
      links={{
        punch: systemLink("pos", "/punch"),
        onRent: systemLink("pos", "/on-rent"),
        stock: systemLink("pos", "/stock"),
        stockIn: systemLink("pos", "/stock/in"),
        items: systemLink("pos", "/stock/items"),
        customers: systemLink("pos", "/customers"),
        sell: systemLink("pos", "/sell"),
        set: systemLink("pos", "/stock/sets/"),
      }}
    />
  );
}
