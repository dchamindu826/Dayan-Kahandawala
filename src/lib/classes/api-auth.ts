import "server-only";
import { getUser, type SessionUser } from "@/lib/auth";

export async function classUser(): Promise<SessionUser | Response> {
  const user = await getUser();
  if (!user) return Response.json({ error: "Signed out" }, { status: 401 });
  if (user.mustChangePassword || !user.systems.includes("classes")) return Response.json({ error: "No class dashboard access" }, { status: 403 });
  return user;
}
