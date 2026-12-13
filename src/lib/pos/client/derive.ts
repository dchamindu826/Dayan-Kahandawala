"use client";

import { nextTier, pointsLedger, pointsOf, rentalState, tierOf, type RentalLite } from "../rules";
import type { Customer, Item, Rental, View } from "./store";

export const lkr = (c: number) => `${c < 0 ? "− " : ""}Rs. ${(Math.abs(c) / 100).toLocaleString("en-LK", { maximumFractionDigits: 2 })}`;
export const fmtDay = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
export const fmtTime = (iso: string) => new Date(iso).toLocaleString("en-GB", { timeZone: "Asia/Colombo", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

/** Name, set and photo of a piece. */
export function describe(v: View, it: Item | undefined) {
  if (!it) return { name: "Unknown piece", where: "", photoId: null as string | null, valueCents: 0, rentPerDayCents: 0 };
  const p = v.partById.get(it.partId);
  const s = p?.setId ? v.setById.get(p.setId) : undefined;
  const c = s ? v.catById.get(s.categoryId) : undefined;
  return {
    name: p?.name ?? "Piece",
    where: s ? `${c?.name ?? ""} · ${s.name}` : "Jewellery pool",
    photoId: (p?.photoId ?? s?.photoId ?? null) as string | null,
    valueCents: (p?.valueCents || it.costCents || 0) as number,
    rentPerDayCents: (p?.rentPerDayCents ?? 0) as number,
  };
}

export const lite = (r: Rental): RentalLite => ({ id: r.id, billCode: r.billCode, customerId: r.customerId, issuedAt: r.issuedAt, dueDate: r.dueDate, status: r.status, discounts: r.discounts, items: r.items });

export function rentalsOf(v: View, c: Customer | undefined) {
  if (!c) return [];
  return v.rentals.filter((r) => r.customerId === c.id).sort((a, b) => b.issuedAt.localeCompare(a.issuedAt));
}

export function loyaltyOf(v: View, c: Customer | undefined) {
  const rs = rentalsOf(v, c);
  const ledger = pointsLedger(rs.map(lite), v.rules);
  const points = pointsOf(ledger);
  return { rentals: rs, ledger, points, tier: tierOf(points, v.tiers), next: nextTier(points, v.tiers) };
}

export function stateOf(r: Rental) {
  return rentalState(lite(r));
}

/** The open bill a piece is out on, if any. */
export function openRentalOfItem(v: View, itemId: string) {
  return v.rentals.find((r) => r.status !== "settled" && r.items.some((l) => l.itemId === itemId && !l.returnedAt && !l.missing));
}

export const maskNic = (nic: string) => (nic.length > 5 ? `${nic.slice(0, 3)}••••${nic.slice(-3)}` : nic);
