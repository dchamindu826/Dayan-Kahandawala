import { db, schema } from "@/db";
import { getUser } from "@/lib/auth";

const MAX = 1_500_000;
const TYPES = ["image/webp", "image/jpeg", "image/png"];

/** Stores one photo (already resized on the device). Returns its id. */
export async function POST(req: Request) {
  const user = await getUser();
  if (!user || !user.permissions.includes("pos.stock")) return Response.json({ error: "Not allowed" }, { status: 403 });
  if (Number(req.headers.get("content-length") || 0) > MAX + 100_000) return Response.json({ error: "Photo is too large" }, { status: 413 });
  const form = await req.formData().catch(() => null);
  const file = form?.get("file");
  if (!(file instanceof File)) return Response.json({ error: "No photo" }, { status: 400 });
  if (!TYPES.includes(file.type)) return Response.json({ error: "Use a JPG, PNG or WebP photo" }, { status: 400 });
  if (file.size > MAX) return Response.json({ error: "Photo is too large" }, { status: 400 });
  const bytes = Buffer.from(await file.arrayBuffer());
  // Check the file really starts like an image of that type
  const sig = bytes.subarray(0, 12).toString("hex");
  const okSig = sig.startsWith("ffd8ff") || sig.startsWith("89504e47") || (sig.startsWith("52494646") && bytes.subarray(8, 12).toString() === "WEBP");
  if (!okSig) return Response.json({ error: "That file is not a photo" }, { status: 400 });
  const w = Number(form?.get("width")) || null;
  const h = Number(form?.get("height")) || null;
  const [row] = await db.insert(schema.media).values({ mime: file.type, bytes, width: w, height: h, createdBy: user.id }).returning({ id: schema.media.id });
  return Response.json({ id: row.id });
}
