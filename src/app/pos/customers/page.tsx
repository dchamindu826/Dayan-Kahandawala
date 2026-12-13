import { PageHead } from "@/components/AppShell";
import Customers from "@/components/pos/Customers";
import { requireUser } from "@/lib/auth";

export const metadata = { title: "Customers" };

export default async function CustomersPage() {
  const user = await requireUser({ system: "pos", permission: "pos.customers" });
  return (
    <>
      <PageHead title="Customers" sub="Found by NIC. Loyalty points come from their bills." />
      <Customers canEdit={user.permissions.includes("pos.customers")} />
    </>
  );
}
