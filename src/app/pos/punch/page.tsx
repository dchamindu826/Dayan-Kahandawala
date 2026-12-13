import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import PunchTabs from "@/components/pos/PunchTabs";

export const metadata = { title: "Punch in & out" };

export default async function PunchPage({ searchParams }: { searchParams: Promise<{ tab?: string; bill?: string }> }) {
  const user = await requireUser({ system: "pos" });
  const canOut = user.permissions.includes("pos.punch_out");
  const canIn = user.permissions.includes("pos.punch_in");
  if (!canOut && !canIn) redirect("/forbidden");
  const sp = await searchParams;
  return <PunchTabs canOut={canOut} canIn={canIn} initial={sp.tab === "in" || !canOut ? "in" : "out"} bill={sp.bill} />;
}
