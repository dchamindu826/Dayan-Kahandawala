import AppShell from "@/components/AppShell";
import { requireUser } from "@/lib/auth";
import { APP_NAV, InstallTags } from "@/lib/apps";

export default async function Layout({ children }: { children: React.ReactNode }) {
  const user = await requireUser({ system: "classes" });
  return (
    <AppShell system="classes" user={user} sections={APP_NAV.classes} offline>
      <InstallTags system="classes" />
      {children}
    </AppShell>
  );
}
