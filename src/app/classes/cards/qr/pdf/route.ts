import { and, asc, eq, inArray, type SQL } from "drizzle-orm";
import { db, schema } from "@/db";
import { getUser } from "@/lib/auth";
import { classBranchScope } from "@/lib/classes/server";
import { pdfResponse, qrSheetPdf } from "@/lib/qr-pdf";

export const dynamic = "force-dynamic";

/** A4 PDF of one student QR sheet: the QR of each student code, 2 x 2 cm, with cut lines. No names. */
export async function GET(req: Request) {
  const user = await getUser();
  if (!user || user.mustChangePassword || !user.permissions.includes("classes.people")) return new Response("Not allowed", { status: 403 });
  const sp = new URL(req.url).searchParams;
  const sheet = Number(sp.get("sheet"));
  if (!Number.isInteger(sheet) || sheet < 1) return new Response("Choose a sheet", { status: 400 });
  const where: SQL[] = [eq(schema.students.qrSheetNo, sheet)];
  const scope = classBranchScope(user);
  if (scope) where.push(inArray(schema.students.branchId, scope));
  const rows = await db.select({ code: schema.students.code }).from(schema.students).where(and(...where)).orderBy(asc(schema.students.code));
  if (!rows.length) return new Response("No students on this sheet", { status: 404 });
  const pdf = qrSheetPdf(rows.map((r) => r.code), `Dayan Kahandawala class QR, sheet #${sheet}`);
  return pdfResponse(pdf, `class-qr-sheet-${sheet}.pdf`, sp.get("download") === "1");
}
