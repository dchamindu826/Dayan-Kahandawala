import { notFound } from "next/navigation";
import { Empty, PageHead } from "@/components/AppShell";
import { requireUser } from "@/lib/auth";
import { APP_NAV } from "@/lib/apps";

const PHASE = { pos: "Phase 3", classes: "Phase 4" } as const;

export default async function Section({ params }: { params: Promise<{ section: string[] }> }) {
  const { section } = await params;
  const item = APP_NAV.classes.flatMap((s) => s.items).find((i) => i.href === `/${section.join("/")}`);
  if (!item) notFound();
  await requireUser({ system: "classes", permission: item.permission });
  return (
    <>
      <PageHead title={item.label} />
      <Empty title="Coming next">This screen is built in {PHASE.classes}. The sign-in, roles and app install already work.</Empty>
    </>
  );
}
