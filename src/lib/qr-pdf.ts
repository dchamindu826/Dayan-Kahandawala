import "server-only";
import { deflateSync } from "node:zlib";
import qrcode from "qrcode-generator";

/**
 * A4 sheet of QR stickers, drawn as vectors so any print shop gets sharp codes.
 * Each QR is 20 mm square with a 5 mm white border inside its own 30 mm cell.
 * Dashed cut lines run along the cell edges; cutting on them leaves the border intact.
 */

const MM = 72 / 25.4;
const PAGE_W = 210;
const PAGE_H = 297;
const QR = 20;
const PAD = 5;
const CELL = QR + PAD * 2;
const COLS = Math.floor((PAGE_W - 20) / CELL); // 6
const ROWS = Math.floor((PAGE_H - 24) / CELL); // 9
export const PER_PAGE = COLS * ROWS; // 54

const f = (n: number) => (Math.round(n * 1000) / 1000).toString();
const pt = (mm: number) => f(mm * MM);
// PDF text strings: escape the characters that end or break a literal string
const esc = (s: string) => s.replace(/[\\()]/g, (c) => `\\${c}`).replace(/[^\x20-\x7e]/g, "?");

function qrRects(text: string, x: number, yTop: number): string {
  const q = qrcode(0, "M");
  q.addData(text);
  q.make();
  const n = q.getModuleCount();
  const m = QR / n;
  let out = "";
  for (let r = 0; r < n; r++) {
    let c = 0;
    while (c < n) {
      if (!q.isDark(r, c)) {
        c++;
        continue;
      }
      const start = c;
      while (c < n && q.isDark(r, c)) c++;
      // PDF y runs up from the bottom of the page; a hair of overlap avoids white seams between rows
      const y = PAGE_H - (yTop + (r + 1) * m);
      out += `${pt(x + start * m)} ${pt(y)} ${pt((c - start) * m)} ${pt(m + 0.02)} re\n`;
    }
  }
  return out + "f\n";
}

function pageStream(codes: string[], header: string): string {
  const gridW = COLS * CELL;
  const rows = Math.ceil(codes.length / COLS);
  const gridH = rows * CELL;
  const left = (PAGE_W - gridW) / 2;
  const top = 16;
  let s = "";
  // Header in the top margin (outside the cut area)
  s += `BT /F1 8 Tf 0.35 g ${pt(left)} ${pt(PAGE_H - 10)} Td (${esc(header)}) Tj ET\n`;
  // Cut lines: dashed light grey along every cell edge, running a little into the margin
  s += `q 0.6 G ${f(0.25)} w [${pt(1.6)} ${pt(1.2)}] 0 d\n`;
  const x0 = left - 4;
  const x1 = left + gridW + 4;
  const y0 = top - 4;
  const y1 = top + gridH + 4;
  for (let r = 0; r <= rows; r++) {
    const y = PAGE_H - (top + r * CELL);
    s += `${pt(x0)} ${f(y * MM)} m ${pt(x1)} ${f(y * MM)} l S\n`;
  }
  for (let c = 0; c <= COLS; c++) {
    const x = left + c * CELL;
    s += `${pt(x)} ${pt(PAGE_H - y0)} m ${pt(x)} ${pt(PAGE_H - y1)} l S\n`;
  }
  s += "Q\n0 g\n";
  codes.forEach((code, i) => {
    const r = Math.floor(i / COLS);
    const c = i % COLS;
    s += qrRects(code, left + c * CELL + PAD, top + r * CELL + PAD);
  });
  return s;
}

/** Build the PDF: one A4 page per 54 codes. */
export function qrSheetPdf(codes: string[], title: string): Buffer {
  const pages: string[][] = [];
  for (let i = 0; i < codes.length; i += PER_PAGE) pages.push(codes.slice(i, i + PER_PAGE));
  if (!pages.length) pages.push([]);

  const objs: (string | Buffer)[] = [];
  const add = (o: string | Buffer) => objs.push(o) && objs.length;
  const catalog = add("");
  const pagesObj = add("");
  const font = add("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>");
  const kids: number[] = [];
  pages.forEach((p, i) => {
    const header = `${title}  |  ${p[0] ?? ""}${p.length > 1 ? ` - ${p[p.length - 1]}` : ""}  |  page ${i + 1} of ${pages.length}  |  cut on the dashed lines`;
    const raw = Buffer.from(pageStream(p, header), "latin1");
    const z = deflateSync(raw);
    const content = add(Buffer.concat([Buffer.from(`<< /Length ${z.length} /Filter /FlateDecode >>\nstream\n`), z, Buffer.from("\nendstream")]));
    kids.push(add(`<< /Type /Page /Parent ${pagesObj} 0 R /MediaBox [0 0 ${pt(PAGE_W)} ${pt(PAGE_H)}] /Resources << /Font << /F1 ${font} 0 R >> >> /Contents ${content} 0 R >>`));
  });
  objs[catalog - 1] = `<< /Type /Catalog /Pages ${pagesObj} 0 R /ViewerPreferences << /PrintScaling /None >> >>`;
  objs[pagesObj - 1] = `<< /Type /Pages /Kids [${kids.map((k) => `${k} 0 R`).join(" ")}] /Count ${kids.length} >>`;
  const info = add(`<< /Title (${esc(title)}) /Producer (Dayan Kahandawala studio system) >>`);

  const parts: Buffer[] = [Buffer.from("%PDF-1.4\n%\xe2\xe3\xcf\xd3\n", "latin1")];
  const offsets: number[] = [];
  let len = parts[0].length;
  objs.forEach((o, i) => {
    offsets.push(len);
    const b = Buffer.concat([Buffer.from(`${i + 1} 0 obj\n`), typeof o === "string" ? Buffer.from(o, "latin1") : o, Buffer.from("\nendobj\n")]);
    parts.push(b);
    len += b.length;
  });
  const xref = [`xref\n0 ${objs.length + 1}\n0000000000 65535 f \n`, ...offsets.map((o) => `${String(o).padStart(10, "0")} 00000 n \n`)].join("");
  parts.push(Buffer.from(`${xref}trailer\n<< /Size ${objs.length + 1} /Root ${catalog} 0 R /Info ${info} 0 R >>\nstartxref\n${len}\n%%EOF\n`));
  return Buffer.concat(parts);
}

export function pdfResponse(pdf: Buffer, filename: string, download: boolean): Response {
  return new Response(new Uint8Array(pdf), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `${download ? "attachment" : "inline"}; filename="${filename.replace(/[^\w.-]/g, "_")}"`,
      "Cache-Control": "private, no-store",
    },
  });
}
