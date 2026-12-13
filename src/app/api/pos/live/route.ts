import { posUser } from "@/lib/pos/api-auth";
import { liveResponse } from "@/lib/live";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/** Server-Sent Events: "changed" whenever any counter or the stock hub saves something. */
export async function GET(req: Request) {
  const user = await posUser();
  if (user instanceof Response) return user;
  return liveResponse(req, "pos_changed");
}
