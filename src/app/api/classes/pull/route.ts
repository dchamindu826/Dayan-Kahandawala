import { classUser } from "@/lib/classes/api-auth";
import { pull } from "@/lib/classes/server";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const user = await classUser();
  if (user instanceof Response) return user;
  const since = new URL(req.url).searchParams.get("since");
  return Response.json(await pull(user, since && !Number.isNaN(Date.parse(since)) ? since : null), { headers: { "cache-control": "no-store" } });
}
