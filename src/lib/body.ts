import "server-only";

/** Reads a JSON body, refusing anything bigger than `max` bytes (default 2 MB). */
export async function readJson(req: Request, max = 2_000_000): Promise<unknown | Response> {
  const declared = Number(req.headers.get("content-length") || 0);
  if (declared > max) return Response.json({ error: "Too much data in one send" }, { status: 413 });
  const text = await req.text().catch(() => "");
  if (text.length > max) return Response.json({ error: "Too much data in one send" }, { status: 413 });
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}
