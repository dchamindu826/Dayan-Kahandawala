import "server-only";
import { sql } from "drizzle-orm";
import { db } from "@/db";

export type PartCount = { partId: string; total: number; in_stock: number; rented: number; damaged: number; lost: number; retired: number; sold: number };

/** Piece counts by status for every piece type. */
export async function partCounts(): Promise<Map<string, PartCount>> {
  const r = await db.execute<{ part_id: string; status: string; n: number }>(sql`select part_id, status, count(*)::int as n from costume_items group by 1, 2`);
  const m = new Map<string, PartCount>();
  for (const row of r.rows) {
    const c = m.get(row.part_id) ?? { partId: row.part_id, total: 0, in_stock: 0, rented: 0, damaged: 0, lost: 0, retired: 0, sold: 0 };
    c[row.status as keyof Omit<PartCount, "partId">] += row.n;
    if (row.status !== "retired" && row.status !== "sold") c.total += row.n;
    m.set(row.part_id, c);
  }
  return m;
}

/** How many complete sets can be issued: the scarcest piece decides. */
export function fullSets(parts: { id: string; qtyPerSet: number }[], counts: Map<string, PartCount>) {
  if (!parts.length) return 0;
  return Math.min(...parts.map((p) => Math.floor((counts.get(p.id)?.in_stock ?? 0) / Math.max(1, p.qtyPerSet))));
}
