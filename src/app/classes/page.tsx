import { PageHead } from "@/components/AppShell";
import ClassOverview from "@/components/classes/ClassOverview";
import { requireUser } from "@/lib/auth";
import { systemLink } from "@/lib/urls";

export const metadata = { title: "Class dashboard" };

export default async function ClassesHome() {
  const user = await requireUser({ system: "classes" });
  return (
    <>
      <PageHead title="Class dashboard" sub={`Signed in as ${user.name}`} />
      <ClassOverview portalHref={systemLink("classes", "/portal")} />
    </>
  );
}
