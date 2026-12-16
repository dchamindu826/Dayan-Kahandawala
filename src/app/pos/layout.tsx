import AppShell from "@/components/AppShell";
import { CounterIssues, CounterSide } from "@/components/pos/CounterBar";
import PosProvider from "@/components/pos/PosProvider";
import { requireUser } from "@/lib/auth";
import { APP_NAV, InstallTags } from "@/lib/apps";
import { loginUrl, systemLink } from "@/lib/urls";
import "@/components/pos/pos.css";

/** Counter screens kept on the device for offline use. */
const OFFLINE_PAGES = ["/", "/punch", "/sell", "/on-rent", "/customers"];

export default async function Layout({ children }: { children: React.ReactNode }) {
  const user = await requireUser({ system: "pos" });
  const branchIds = user.isSuperAdmin ? [] : user.branchIds;
  return (
    <AppShell system="pos" user={user} nav={APP_NAV.pos} offline sideTop={<CounterSide allowedBranchIds={branchIds} loginUrl={loginUrl(systemLink("pos", "/"))} />}>
      <InstallTags system="pos" />
      <PosProvider userId={user.id} branchIds={branchIds} pages={OFFLINE_PAGES.map((p) => systemLink("pos", p))} />
      <CounterIssues />
      {children}
    </AppShell>
  );
}
