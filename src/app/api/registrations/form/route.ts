import { z } from "zod";
import { checkFormToken, ingestRows } from "@/lib/classes/registrations-server";

export const dynamic = "force-dynamic";

const body = z.object({
  headers: z.array(z.string().max(600)).min(1).max(80),
  // One new answer, or many when the script sends all past answers
  values: z.array(z.unknown()).max(80).optional(),
  rows: z.array(z.array(z.unknown()).max(80)).max(500).optional(),
});

/**
 * Called by the Apps Script on the Google Form's response sheet (see Classes → Registrations → Connect Google Form).
 * Protected by the link key made there, sent in the X-Form-Key header.
 */
export async function POST(req: Request) {
  if (!(await checkFormToken(req.headers.get("x-form-key")))) return Response.json({ error: "Wrong or missing link key" }, { status: 401 });
  const len = Number(req.headers.get("content-length") || 0);
  if (len > 2_000_000) return Response.json({ error: "Too much at once; send up to 500 rows" }, { status: 413 });
  let parsed: z.infer<typeof body>;
  try {
    parsed = body.parse(await req.json());
  } catch {
    return Response.json({ error: "Send { headers, values } or { headers, rows }" }, { status: 400 });
  }
  const rows = parsed.rows ?? (parsed.values ? [parsed.values] : []);
  const r = await ingestRows(parsed.headers, rows, "form");
  return Response.json({ ok: true, ...r });
}
