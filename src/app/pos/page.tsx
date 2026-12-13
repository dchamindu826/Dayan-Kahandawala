import { PageHead, Tile } from "@/components/AppShell";
import { requireUser } from "@/lib/auth";

export const metadata = { title: "Costume POS" };

export default async function PosHome() {
  const user = await requireUser({ system: "pos" });
  return (
    <>
      <PageHead title="Costume POS" sub={`Signed in as ${user.name}`} />
      <div className="tiles">
        <Tile label="On rent now" value="0" hint="Costume stock arrives in Phase 3" />
        <Tile label="Due back today" value="0" />
        <Tile label="Customers" value="0" />
      </div>
    </>
  );
}
