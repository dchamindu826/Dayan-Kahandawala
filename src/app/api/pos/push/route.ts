import { posUser } from "@/lib/pos/api-auth";
import { applyOps } from "@/lib/pos/server";
import { readJson } from "@/lib/body";

export const dynamic = "force-dynamic";

/** Changes made on a counter device (in order). Each has its own id, so sending twice is safe. */
export async function POST(req: Request) {
  const user = await posUser();
  if (user instanceof Response) return user;
  const body = (await readJson(req)) as { ops?: unknown[] } | Response | null;
  if (body instanceof Response) return body;
  if (!body || !Array.isArray(body.ops)) return Response.json({ error: "Expected { ops: [] }" }, { status: 400 });
  return Response.json({ results: await applyOps(user, body.ops as unknown[]) });
}
