/** Money on a made-to-order job, worked out from its payments. Shared by server and screens. */
export type OrderPay = { kind: "advance" | "balance" | "deposit" | "damage" | "refund"; amountCents: number };

export function orderMoney(o: { totalCents: number; depositCents: number; kind: "rent" | "sell" }, pays: OrderPay[]) {
  const sum = (k: OrderPay["kind"]) => pays.filter((p) => p.kind === k).reduce((a, p) => a + p.amountCents, 0);
  const paidCents = sum("advance") + sum("balance") - sum("refund");
  const depositHeldCents = sum("deposit");
  const damageCents = sum("damage");
  return {
    paidCents,
    dueCents: Math.max(0, o.totalCents - paidCents),
    depositHeldCents,
    // Deposit agreed but not taken yet (rent orders only)
    depositDueCents: o.kind === "rent" ? Math.max(0, o.depositCents - depositHeldCents) : 0,
    damageCents,
  };
}

export const ORDER_STATUS_LABEL: Record<string, string> = {
  ordered: "Ordered",
  making: "Being made",
  ready: "Ready",
  delivered: "With the customer",
  returned: "Returned",
  closed: "Closed",
  cancelled: "Cancelled",
};

export const orderCodeFor = (id: string) => {
  let x = parseInt(id.replace(/-/g, "").slice(0, 10), 16);
  const alphabet = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";
  let s = "";
  for (let i = 0; i < 8; i++) {
    s = alphabet[x % 31] + s;
    x = Math.floor(x / 31);
  }
  return `O-${s}`;
};
