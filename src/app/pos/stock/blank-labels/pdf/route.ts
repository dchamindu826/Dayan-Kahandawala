import { and, asc, eq, isNull, type SQL } from "drizzle-orm";
import { db, schema } from "@/db";
import { getUser } from "@/lib/auth";
import { pdfResponse, qrSheetPdf } from "@/lib/qr-pdf";

export const dynamic = "force-dynamic";

/** A4 PDF of one run of blank labels: QR only, 2 x 2 cm, with cut lines. ?only=free leaves out used ones. */
export async function GET(req: Request) {
  const user = await getUser();
  if (!user || user.mustChangePassword || !user.permissions.includes("pos.stock")) return new Response("Not allowed", { status: 403 });
  const sp = new URL(req.url).searchParams;
  const batch = Number(sp.get("batch"));
  if (!Number.isInteger(batch) || batch < 1) return new Response("Choose a run", { status: 400 });
  const where: SQL[] = [eq(schema.qrLabels.batchNo, batch), isNull(schema.qrLabels.voidedAt)];
  if (sp.get("only") === "free") where.push(isNull(schema.qrLabels.itemId));
  const rows = await db.select({ code: schema.qrLabels.code }).from(schema.qrLabels).where(and(...where)).orderBy(asc(schema.qrLabels.code));
  if (!rows.length) return new Response("No labels to print in this run", { status: 404 });
  const pdf = qrSheetPdf(rows.map((r) => r.code), `Dayan Kahandawala costume labels, run #${batch}`);
  return pdfResponse(pdf, `costume-labels-run-${batch}.pdf`, sp.get("download") === "1");
}
