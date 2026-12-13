import { PageHead } from "@/components/AppShell";
import Overview from "@/components/pos/Overview";
import { requireUser } from "@/lib/auth";
import { systemLink } from "@/lib/urls";

export const metadata = { title: "Costume POS" };

export default async function PosHome() {
  const user = await requireUser({ system: "pos" });
  return (
    <>
      <PageHead title="Costume POS" sub={`Signed in as ${user.name}`} />
      <Overview links={{ punch: systemLink("pos", "/punch"), onRent: systemLink("pos", "/on-rent"), stock: systemLink("pos", "/stock"), customers: systemLink("pos", "/customers") }} />
    </>
  );
}
