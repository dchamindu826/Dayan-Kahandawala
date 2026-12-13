import AppShell from "@/components/AppShell";
import { requireUser } from "@/lib/auth";
import { APP_NAV } from "@/lib/apps";

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const user = await requireUser({ system: "admin" });
  return (
    <AppShell system="admin" user={user} nav={APP_NAV.admin}>
      {children}
    </AppShell>
  );
}
