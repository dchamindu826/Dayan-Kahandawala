import { posUser } from "@/lib/pos/api-auth";
import { pull } from "@/lib/pos/server";

export const dynamic = "force-dynamic";

/** Full data on first load, then only what changed since ?since=<serverTime of last pull>. */
export async function GET(req: Request) {
  const user = await posUser();
  if (user instanceof Response) return user;
  const since = new URL(req.url).searchParams.get("since");
  const valid = since && !Number.isNaN(Date.parse(since)) ? since : null;
  return Response.json(await pull(valid), { headers: { "cache-control": "no-store" } });
}
