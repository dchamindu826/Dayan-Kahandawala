"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { addDays, dayDiff, discountsFor, normNic, todayLK, validNic } from "@/lib/pos/rules";
import { issueRental, type Item } from "@/lib/pos/client/store";
import { usePos } from "@/lib/pos/client/usePos";
import { describe, lite, lkr, loyaltyOf, openRentalOfItem } from "@/lib/pos/client/derive";
import { normalizePhone } from "@/lib/phone";
import { useScanner } from "./useScanner";
import AllocateLabel from "./AllocateLabel";
import { ReceiptModal } from "./Receipt";

const DEFAULT_DAYS = 3;
type Msg = { text: string; err?: boolean } | null;

export default function PunchOut() {
  const v = usePos();
  const [cart, setCart] = useState<string[]>([]);
  const [code, setCode] = useState("");
  const [msg, setMsg] = useState<Msg>(null);
  const [pickSet, setPickSet] = useState("");
  const [nic, setNic] = useState("");
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [fb, setFb] = useState(false);
  const [event, setEvent] = useState("");
  const [outDate, setOutDate] = useState(todayLK());
  const [days, setDays] = useState(DEFAULT_DAYS);
  const [rent, setRent] = useState("");
  const [rentTouched, setRentTouched] = useState(false);
  const [deposit, setDeposit] = useState("");
  const [method, setMethod] = useState<"cash" | "bank" | "card" | "online">("cash");
  const [off, setOff] = useState<string[]>([]);
  const [force, setForce] = useState<string[]>([]);
  const [err, setErr] = useState("");
  const [bill, setBill] = useState<string | null>(null);
  const scanRef = useRef<HTMLInputElement>(null);

  // ---------- items ----------
  const inBranch = (it: Item) => !v.branchId || !it.branchId || it.branchId === v.branchId;
  function add(raw: string) {
    const c = raw.trim().toUpperCase();
    if (!c) return;
    if (c.startsWith("B-")) return setMsg({ text: `${c} is a bill. Use Punch in to return it.`, err: true });
    const it = v.itemByCode.get(c);
    if (!it && /^DK-\d+$/.test(c)) {
      setMsg({ text: `${c} — this label is not on a piece yet`, err: true });
      return setAllocate(c);
    }
    if (!it) return setMsg({ text: `${c} — not in the stock list`, err: true });
    if (cart.includes(it.id)) return setMsg({ text: `${c} is already on this bill`, err: true });
    if (it.status !== "in_stock") {
      const r = it.status === "rented" ? openRentalOfItem(v, it.id) : undefined;
      return setMsg({ text: `${c} is ${it.status.replace("_", " ")}${r ? ` on bill ${r.billCode}` : ""} — can't issue`, err: true });
    }
    if (!inBranch(it)) return setMsg({ text: `${c} belongs to another branch`, err: true });
    setCart((x) => [...x, it.id]);
    setMsg({ text: `Added ${c} · ${describe(v, it).name}` });
  }
  useScanner((c) => add(c));
  // A blank label put on a piece from the pop-up goes on this bill once the piece has synced in
  const [allocate, setAllocate] = useState<string | null>(null);
  const [justAllocated, setJustAllocated] = useState<string | null>(null);
  useEffect(() => {
    if (justAllocated && v.itemByCode.has(justAllocated)) {
      setJustAllocated(null);
      add(justAllocated);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [justAllocated, v.itemByCode]);
  const allocatePopup = allocate && <AllocateLabel key={allocate} code={allocate} onClose={() => setAllocate(null)} onDone={(c) => setJustAllocated(c)} />;

  const sets = useMemo(() => v.sets.filter((s) => v.parts.some((p) => p.setId === s.id)), [v.sets, v.parts]);
  const pool = v.parts.filter((p) => !p.setId);
  // Lowest number first, so pieces are used evenly and easy to find on the shelf
  const available = (partId: string, taken: string[]) =>
    v.items.filter((i) => i.partId === partId && i.status === "in_stock" && inBranch(i) && !taken.includes(i.id)).sort((a, b) => a.code.localeCompare(b.code));

  function addFullSet(setId: string) {
    const parts = v.parts.filter((p) => p.setId === setId);
    const picked: string[] = [];
    const short: string[] = [];
    for (const p of parts) {
      const av = available(p.id, [...cart, ...picked]).slice(0, p.qtyPerSet);
      if (av.length < p.qtyPerSet) short.push(p.name);
      picked.push(...av.map((i) => i.id));
    }
    if (short.length) return setMsg({ text: `Not enough in stock for a full set: ${short.join(", ")}`, err: true });
    setCart((x) => [...x, ...picked]);
    setMsg({ text: `Added a full ${v.setById.get(setId)?.name} (${picked.length} pieces)` });
  }
  function addOne(partId: string) {
    const [it] = available(partId, cart);
    if (!it) return setMsg({ text: "None of that piece in stock", err: true });
    setCart((x) => [...x, it.id]);
    setMsg({ text: `Added ${it.code}` });
  }

  const groups = useMemo(() => {
    const g = new Map<string, { title: string; where: string; photoId: string | null; items: Item[] }>();
    for (const id of cart) {
      const it = v.itemById.get(id);
      if (!it) continue;
      const d = describe(v, it);
      const cur = g.get(it.partId) ?? { title: d.name, where: d.where, photoId: d.photoId, items: [] };
      cur.items.push(it);
      g.set(it.partId, cur);
    }
    return [...g.values()];
  }, [cart, v]);

  // ---------- customer ----------
  const nicN = normNic(nic);
  const known = validNic(nicN) ? v.customerByNic.get(nicN) : undefined;
  const loyalty = loyaltyOf(v, known);
  useEffect(() => {
    if (known) {
      setName(known.name);
      setPhone(known.phone ?? "");
      setFb(known.fbFollower);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [known?.id]);

  // ---------- money ----------
  const suggested = cart.reduce((a, id) => a + describe(v, v.itemById.get(id)).rentPerDayCents, 0) * days;
  useEffect(() => {
    if (!rentTouched) setRent(suggested ? String(suggested / 100) : "");
  }, [suggested, rentTouched]);
  const rentCents = Math.round((Number(String(rent).replace(/[,\s]/g, "")) || 0) * 100);
  const depositCents = Math.round((Number(String(deposit).replace(/[,\s]/g, "")) || 0) * 100);
  const disc = discountsFor({ discounts: v.discounts, tiers: v.tiers, pastRentals: loyalty.rentals.map(lite), points: loyalty.points, fb, pieces: cart.length, rentCents, off, force });
  const dueDate = addDays(outDate, days);

  function reset() {
    setCart([]); setNic(""); setName(""); setPhone(""); setFb(false); setEvent(""); setOutDate(todayLK()); setDays(DEFAULT_DAYS);
    setRent(""); setRentTouched(false); setDeposit(""); setMethod("cash"); setOff([]); setForce([]); setErr(""); setMsg(null);
  }

  function issue() {
    setErr("");
    if (!cart.length) return setErr("Scan at least one piece");
    if (!validNic(nicN)) return setErr("Enter the customer's NIC number (e.g. 199012345678 or 901234567V)");
    if (name.trim().length < 2) return setErr("Enter the customer's name");
    if (phone && !normalizePhone(phone)) return setErr("Enter a valid mobile number, or leave it empty");
    if (!(days >= 1)) return setErr("Rental days must be 1 or more");
    if (!rent || Number.isNaN(Number(String(rent).replace(/[,\s]/g, "")))) return setErr("Enter the rent amount");
    if (v.branches.length > 1 && !v.branchId) return setErr("Pick this counter's branch at the top first");
    const r = issueRental({
      customer: { nic: nicN, name: name.trim(), phone: normalizePhone(phone) ?? null, fbFollower: fb },
      event: event.trim() || null,
      outDate,
      days,
      dueDate,
      itemIds: cart,
      rentCents,
      discounts: disc.lines.filter((l) => l.on && l.amountCents > 0).map((l) => ({ id: l.id, name: l.name, amountCents: l.amountCents, manual: l.manual || undefined })),
      depositCents,
      method,
    });
    setBill(r.id);
    reset();
  }

  return (
    <>
      {allocatePopup}
      <div className="pos-grid">
        <div style={{ display: "grid", gap: 16 }}>
          <div className="panel glass">
            <h2>Scan pieces</h2>
            <form className="scan" onSubmit={(e) => { e.preventDefault(); add(code); setCode(""); }}>
              <input ref={scanRef} className="input" value={code} onChange={(e) => setCode(e.target.value)} placeholder="Scan a QR label or type the code" autoFocus aria-label="Piece code" />
              <button className="btn">Add</button>
            </form>
            <div className={`scan-msg ${msg?.err ? "err" : "ok"}`} role="status">{msg?.text}</div>
            <div className="form-grid" style={{ marginTop: 6 }}>
              <label className="field">
                <span>Or pick a set</span>
                <select className="input" value={pickSet} onChange={(e) => setPickSet(e.target.value)}>
                  <option value="">Choose a set…</option>
                  {sets.map((s) => <option key={s.id} value={s.id}>{v.catById.get(s.categoryId)?.name} · {s.name}</option>)}
                </select>
              </label>
              {pool.length > 0 && (
                <label className="field">
                  <span>Jewellery</span>
                  <select className="input" value="" onChange={(e) => e.target.value && addOne(e.target.value)}>
                    <option value="">Add one…</option>
                    {pool.map((p) => <option key={p.id} value={p.id}>{p.name} ({available(p.id, cart).length} in)</option>)}
                  </select>
                </label>
              )}
            </div>
            {pickSet && (
              <div className="quick">
                <button type="button" className="btn sm" onClick={() => addFullSet(pickSet)}>+ Full set</button>
                {v.parts.filter((p) => p.setId === pickSet).map((p) => (
                  <button key={p.id} type="button" className="btn ghost sm" onClick={() => addOne(p.id)} disabled={!available(p.id, cart).length}>
                    + {p.name} ({available(p.id, cart).length})
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="panel glass">
            <h2>On this bill · {cart.length} piece{cart.length === 1 ? "" : "s"}</h2>
            {groups.length === 0 ? (
              <p style={{ color: "var(--muted)", margin: 0 }}>Scan the QR label on each piece, or add a full set.</p>
            ) : (
              groups.map((g) => (
                <div key={g.title + g.where} className="cart-group">
                  {g.photoId ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={`/api/media/${g.photoId}`} alt="" className="th" />
                  ) : (
                    <span className="th ph" />
                  )}
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <strong>{g.title}</strong> <span className="meta">× {g.items.length} · {g.where}</span>
                    <div className="codes">
                      {g.items.map((it) => (
                        <span key={it.id} className="code-chip">
                          {it.code}
                          <button type="button" aria-label={`Remove ${it.code}`} onClick={() => setCart((x) => x.filter((i) => i !== it.id))}>×</button>
                        </span>
                      ))}
                    </div>
                  </div>
                </div>
              ))
            )}
            {cart.length > 0 && <button type="button" className="btn ghost sm" style={{ marginTop: 10 }} onClick={() => setCart([])}>Clear all</button>}
          </div>
        </div>

        <div className="panel glass">
          <h2>Customer & payment</h2>
          <div className="form-grid">
            <label className="field full">
              <span>NIC number</span>
              <input className="input" value={nic} onChange={(e) => setNic(e.target.value)} placeholder="199012345678 or 901234567V" style={{ textTransform: "uppercase" }} />
            </label>
          </div>
          {known ? (
            <div className="cust-card">
              <span><strong>{known.name}</strong> {loyalty.tier && <span className="tier">{loyalty.tier.name}</span>}</span>
              <span className="meta">{loyalty.points} points · {loyalty.rentals.length} past bill{loyalty.rentals.length === 1 ? "" : "s"}{loyalty.next ? ` · ${loyalty.next.minPoints - loyalty.points} to ${loyalty.next.name}` : ""}</span>
              {loyalty.rentals.some((r) => r.status !== "settled") && <span className="badge today" style={{ width: "fit-content" }}>Has a bill not settled yet</span>}
            </div>
          ) : validNic(nicN) ? (
            <div className="cust-card"><span>New customer — they will be saved with this bill.</span></div>
          ) : null}
          <div className="form-grid" style={{ marginTop: 10 }}>
            <label className="field"><span>Name</span><input className="input" value={name} onChange={(e) => setName(e.target.value)} /></label>
            <label className="field"><span>Mobile</span><input className="input" type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="07X XXX XXXX" /></label>
            <label className="check full" style={{ width: "fit-content" }}><input type="checkbox" checked={fb} onChange={(e) => setFb(e.target.checked)} /> Follows our Facebook page</label>
            <label className="field full"><span>Event (optional)</span><input className="input" value={event} onChange={(e) => setEvent(e.target.value)} placeholder="e.g. School concert, wedding" /></label>
            <label className="field"><span>Out date</span><input className="input" type="date" value={outDate} onChange={(e) => setOutDate(e.target.value || todayLK())} /></label>
            <label className="field"><span>Days</span><input className="input" type="number" min={1} max={60} value={days} onChange={(e) => setDays(Math.max(1, Number(e.target.value) || 1))} /></label>
            <label className="field full"><span>Return by</span><input className="input" type="date" value={dueDate} min={addDays(outDate, 1)} onChange={(e) => e.target.value && setDays(Math.max(1, dayDiff(e.target.value, outDate)))} /></label>
            <label className="field full">
              <span>Rent for {days} day{days > 1 ? "s" : ""} (Rs.){suggested ? ` — suggested ${lkr(suggested)}` : ""}</span>
              <input className="input" inputMode="decimal" value={rent} onChange={(e) => { setRent(e.target.value); setRentTouched(true); }} />
            </label>
          </div>

          {disc.lines.length > 0 && (
            <div style={{ marginTop: 10 }}>
              {disc.lines.map((l) => (
                <label key={l.id} className={`disc ${l.eligible ? "" : "no"}`}>
                  <input
                    type="checkbox"
                    checked={l.on}
                    onChange={(e) => {
                      if (l.eligible) setOff((x) => (e.target.checked ? x.filter((i) => i !== l.id) : [...x, l.id]));
                      else setForce((x) => (e.target.checked ? [...x, l.id] : x.filter((i) => i !== l.id)));
                    }}
                  />
                  <span style={{ flex: 1 }}>
                    {l.name} <span className="meta">({l.label})</span>
                    {!l.eligible && <small>{l.why}{l.on ? " — applied by hand, saved in the audit" : ""}</small>}
                  </span>
                  <b>{l.amountCents ? `− ${lkr(l.amountCents)}` : ""}</b>
                </label>
              ))}
            </div>
          )}

          <div className="sum"><span>Rent payable</span><b>{lkr(disc.netCents)}</b></div>
          <div className="form-grid" style={{ marginTop: 6 }}>
            <label className="field"><span>Deposit (refunded on return)</span><input className="input" inputMode="decimal" value={deposit} onChange={(e) => setDeposit(e.target.value)} placeholder="e.g. 10000" /></label>
            <label className="field"><span>Paid by</span>
              <select className="input" value={method} onChange={(e) => setMethod(e.target.value as typeof method)}>
                <option value="cash">Cash</option><option value="bank">Bank transfer</option><option value="card">Card</option><option value="online">Online</option>
              </select>
            </label>
          </div>
          <div className="sum big"><span>Collect now</span><b>{lkr(disc.netCents + depositCents)}</b></div>
          {err && <div className="alert" role="alert" style={{ marginTop: 8 }}>{err}</div>}
          <button type="button" className="btn" style={{ width: "100%", height: 50, marginTop: 10, fontSize: 16 }} onClick={issue} disabled={!v.ready}>
            Issue & print bill
          </button>
          {!v.online && <p className="meta" style={{ marginTop: 8 }}>Offline: the bill is saved on this device and sent when the internet is back.</p>}
        </div>
      </div>
      {bill && <ReceiptModal v={v} rentalId={bill} kind="issue" onClose={() => { setBill(null); scanRef.current?.focus(); }} />}
    </>
  );
}
