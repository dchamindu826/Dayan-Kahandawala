import { PageHead } from "@/components/AppShell";
import Sell from "@/components/pos/Sell";
import { requireUser } from "@/lib/auth";

export const metadata = { title: "Sell" };

export default async function SellPage() {
  await requireUser({ system: "pos", permission: "pos.sell" });
  return (
    <>
      <PageHead title="Sell" sub="Sell pieces from the rent stock, sale products, or anything else" />
      <Sell />
    </>
  );
}
