import { PageHead } from "@/components/AppShell";
import Portal from "@/components/classes/Portal";
import { requireUser } from "@/lib/auth";

export const metadata = { title: "Student portal" };

export default async function PortalPage() {
  const user = await requireUser({ system: "classes", permission: "classes.portal" });
  return (
    <>
      <PageHead title="Student portal" sub="Scan the class card: attendance, fees and a receipt. Parents get an SMS." />
      <Portal canPay={user.permissions.includes("classes.portal")} />
    </>
  );
}
