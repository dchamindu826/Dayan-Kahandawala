import AppShell from "@/components/AppShell";
import { ClassIssues, ClassSide } from "@/components/classes/ClassBar";
import ClassProvider from "@/components/classes/ClassProvider";
import { requireUser } from "@/lib/auth";
import { APP_NAV, InstallTags } from "@/lib/apps";
import { loginUrl, systemLink } from "@/lib/urls";
import "@/components/pos/pos.css";

/** Screens kept on the device for offline use. */
const OFFLINE_PAGES = ["/", "/portal"];

export default async function Layout({ children }: { children: React.ReactNode }) {
  const user = await requireUser({ system: "classes" });
  const branchIds = user.isSuperAdmin ? [] : user.branchIds;
  return (
    <AppShell system="classes" user={user} nav={APP_NAV.classes} offline sideTop={<ClassSide allowedBranchIds={branchIds} loginUrl={loginUrl(systemLink("classes", "/"))} />}>
      <InstallTags system="classes" />
      <ClassProvider userId={user.id} branchIds={branchIds} pages={OFFLINE_PAGES.map((p) => systemLink("classes", p))} />
      <ClassIssues />
      {children}
    </AppShell>
  );
}
