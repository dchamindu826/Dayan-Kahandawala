import AppShell from "@/components/AppShell";
import { requireUser } from "@/lib/auth";
import { APP_NAV, InstallTags } from "@/lib/apps";

export default async function Layout({ children }: { children: React.ReactNode }) {
  const user = await requireUser({ system: "pos" });
  return (
    <AppShell system="pos" user={user} sections={APP_NAV.pos} offline>
      <InstallTags system="pos" />
      {children}
    </AppShell>
  );
}
