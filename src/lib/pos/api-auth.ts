import "server-only";
import { getUser, type SessionUser } from "@/lib/auth";

/** For POS API routes: a signed-in user who can open the POS, or a 401/403 response. */
export async function posUser(): Promise<SessionUser | Response> {
  const user = await getUser();
  if (!user) return Response.json({ error: "Signed out" }, { status: 401 });
  if (user.mustChangePassword || !user.systems.includes("pos")) return Response.json({ error: "No POS access" }, { status: 403 });
  return user;
}
