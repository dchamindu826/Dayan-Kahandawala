import { redirect } from "next/navigation";
import { homeFor, requireUser } from "@/lib/auth";

/** Old system picker address: everyone now goes straight to the system their role opens. */
export default async function SelectPage() {
  const user = await requireUser();
  redirect(homeFor(user));
}
