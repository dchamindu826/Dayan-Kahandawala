import { classUser } from "@/lib/classes/api-auth";
import { liveResponse } from "@/lib/live";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(req: Request) {
  const user = await classUser();
  if (user instanceof Response) return user;
  return liveResponse(req, "classes_changed");
}
