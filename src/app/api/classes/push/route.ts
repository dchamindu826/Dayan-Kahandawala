import { classUser } from "@/lib/classes/api-auth";
import { applyOps } from "@/lib/classes/server";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const user = await classUser();
  if (user instanceof Response) return user;
  const body = await req.json().catch(() => null);
  if (!body || !Array.isArray(body.ops)) return Response.json({ error: "Expected { ops: [] }" }, { status: 400 });
  return Response.json({ results: await applyOps(user, body.ops) });
}
