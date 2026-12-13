import { PageHead } from "@/components/AppShell";
import OnRent from "@/components/pos/OnRent";
import { requireUser } from "@/lib/auth";
import { systemLink } from "@/lib/urls";

export const metadata = { title: "On rent" };

export default async function OnRentPage() {
  await requireUser({ system: "pos", permission: "pos.on_rent" });
  return (
    <>
      <PageHead title="On rent" sub="Every bill that is not settled yet" />
      <OnRent punchHref={systemLink("pos", "/punch")} />
    </>
  );
}
