import { PageHead, Tile } from "@/components/AppShell";
import { requireUser } from "@/lib/auth";

export const metadata = { title: "Class dashboard" };

export default async function ClassesHome() {
  const user = await requireUser({ system: "classes" });
  return (
    <>
      <PageHead title="Class dashboard" sub={`Signed in as ${user.name}`} />
      <div className="tiles">
        <Tile label="Classes today" value="0" hint="Classes arrive in Phase 4" />
        <Tile label="Students" value="0" />
        <Tile label="Fees this month" value="Rs. 0" />
      </div>
    </>
  );
}
