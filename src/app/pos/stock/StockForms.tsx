"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { keepValues } from "@/lib/keep-form";
import { useRouter } from "next/navigation";
import Sheet from "@/components/Sheet";
import { useScanner } from "@/components/pos/useScanner";
import { checkLabel } from "./blank-labels/actions";
import { deleteStock, saveCategory, savePart, saveSet, setItemStatus, type StockResult } from "./actions";

type Opt = { id: string; name: string };

function useDone(state: StockResult, close: () => void) {
  useEffect(() => {
    if (state?.ok) close();
  }, [state, close]);
}
const Err = ({ state }: { state: StockResult }) => (state?.error ? <div className="alert" style={{ marginTop: 12 }}>{state.error}</div> : null);
const Foot = ({ close, pending, label }: { close: () => void; pending: boolean; label: string }) => (
  <div className="form-foot">
    <button type="button" className="btn ghost" onClick={close}>Cancel</button>
    <button className="btn" disabled={pending}>{pending ? "Saving…" : label}</button>
  </div>
);
const rs = (c?: number) => (c ? String(c / 100) : "");

/** Picks a photo, shrinks it on this device (max 1200px WebP) and uploads it. */
export function PhotoInput({ name = "photoId", initial }: { name?: string; initial?: string | null }) {
  const [id, setId] = useState(initial ?? "");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const input = useRef<HTMLInputElement>(null);

  async function pick(f: File) {
    setErr("");
    setBusy(true);
    try {
      const bmp = await createImageBitmap(f);
      const scale = Math.min(1, 1200 / Math.max(bmp.width, bmp.height));
      const c = document.createElement("canvas");
      c.width = Math.round(bmp.width * scale);
      c.height = Math.round(bmp.height * scale);
      c.getContext("2d")!.drawImage(bmp, 0, 0, c.width, c.height);
      const blob: Blob = await new Promise((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error("Could not read photo"))), "image/webp", 0.82));
      const fd = new FormData();
      fd.append("file", new File([blob], "photo.webp", { type: blob.type || "image/webp" }));
      fd.append("width", String(c.width));
      fd.append("height", String(c.height));
      const r = await fetch("/api/media/upload", { method: "POST", body: fd });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error || "Upload failed");
      setId(j.id);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Upload failed");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="photo-in">
      <input type="hidden" name={name} value={id} />
      {id ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={`/api/media/${id}`} alt="" />
      ) : (
        <div className="ph">No photo</div>
      )}
      <div style={{ display: "grid", gap: 6 }}>
        <button type="button" className="btn ghost sm" onClick={() => input.current?.click()} disabled={busy}>
          {busy ? "Uploading…" : id ? "Change photo" : "Add photo"}
        </button>
        {id && <button type="button" className="btn ghost sm" onClick={() => setId("")}>Remove</button>}
        {err && <small style={{ color: "var(--bad)" }}>{err}</small>}
      </div>
      <input ref={input} type="file" accept="image/*" capture="environment" hidden onChange={(e) => e.target.files?.[0] && pick(e.target.files[0])} />
    </div>
  );
}

// ---------------- category ----------------
type Cat = { id: string; name: string; code: string; description: string | null };
export function CategorySheet({ cat }: { cat?: Cat }) {
  return (
    <Sheet trigger={cat ? "Edit" : "+ New category"} title={cat ? `Edit ${cat.name}` : "New category"} className={cat ? "btn ghost sm" : "btn ghost"}>
      {(close) => <CategoryForm cat={cat} close={close} />}
    </Sheet>
  );
}
function CategoryForm({ cat, close }: { cat?: Cat; close: () => void }) {
  const [state, action, pending] = useActionState<StockResult, FormData>(saveCategory, undefined);
  useDone(state, close);
  return (
    <form onSubmit={keepValues(action)} noValidate>
      <input type="hidden" name="id" value={cat?.id ?? ""} />
      <div className="form-grid">
        <label className="field"><span>Name</span><input className="input" name="name" defaultValue={cat?.name} placeholder="Kandyan Female Costume" autoFocus /></label>
        <label className="field"><span>Code (on QR labels)</span><input className="input" name="code" defaultValue={cat?.code} placeholder="KAN" style={{ textTransform: "uppercase" }} /></label>
        <label className="field full"><span>Description</span><input className="input" name="description" defaultValue={cat?.description ?? ""} /></label>
      </div>
      <Err state={state} />
      <Foot close={close} pending={pending} label="Save category" />
    </form>
  );
}

// ---------------- set ----------------
type SetT = { id: string; categoryId: string; name: string; code: string; description: string | null; photoId: string | null };
export function SetSheet({ set, categories, categoryId, openBase }: { set?: SetT; categories: Opt[]; categoryId?: string; openBase?: string }) {
  return (
    <Sheet trigger={set ? "Edit set" : "+ New set"} title={set ? `Edit ${set.name}` : "New costume set"} className={set ? "btn ghost sm" : "btn"}>
      {(close) => <SetForm set={set} categories={categories} categoryId={categoryId} close={close} openBase={openBase} />}
    </Sheet>
  );
}
function SetForm({ set, categories, categoryId, close, openBase }: { set?: SetT; categories: Opt[]; categoryId?: string; close: () => void; openBase?: string }) {
  const [state, action, pending] = useActionState<StockResult, FormData>(saveSet, undefined);
  const router = useRouter();
  useEffect(() => {
    if (state?.ok) {
      close();
      // Open the new set so its pieces can be added straight away
      if (!set && openBase && state.id) router.push(`${openBase}${state.id}`);
    }
  }, [state, close, set, openBase, router]);
  if (!categories.length) return <p style={{ color: "var(--muted)" }}>Add a category first (e.g. Kandyan Female Costume).</p>;
  return (
    <form onSubmit={keepValues(action)} noValidate>
      <input type="hidden" name="id" value={set?.id ?? ""} />
      <div className="form-grid">
        <label className="field"><span>Category</span>
          <select className="input" name="categoryId" defaultValue={set?.categoryId ?? categoryId ?? (categories.length === 1 ? categories[0].id : "")}>
            <option value="" disabled>Pick a category</option>
            {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </label>
        <label className="field"><span>Set code (on QR labels)</span><input className="input" name="code" defaultValue={set?.code} placeholder="A" style={{ textTransform: "uppercase" }} /></label>
        <label className="field full"><span>Name</span><input className="input" name="name" defaultValue={set?.name} placeholder="SET A" autoFocus /></label>
        <label className="field full"><span>Description</span><input className="input" name="description" defaultValue={set?.description ?? ""} placeholder="Teal & gold saree drape, pearl trim" /></label>
        <div className="field full"><span>Photo</span><PhotoInput initial={set?.photoId} /></div>
      </div>
      <Err state={state} />
      <Foot close={close} pending={pending} label={set ? "Save set" : "Create set"} />
    </form>
  );
}

// ---------------- part ----------------
type PartT = { id: string; setId: string | null; name: string; code: string; kind: "costume" | "jewellery"; qtyPerSet: number; valueCents: number; rentPerDayCents: number; photoId: string | null };
export function PartSheet({ part, setId, jewellery, branches = [] }: { part?: PartT; setId: string | null; jewellery?: boolean; branches?: Opt[] }) {
  const label = part ? "Edit" : jewellery ? "+ Jewellery type" : "+ Add piece";
  return (
    <Sheet trigger={label} title={part ? `Edit ${part.name}` : jewellery ? "New jewellery type" : "New piece for this set"} className={part ? "btn ghost sm" : "btn"}>
      {(close) => <PartForm part={part} setId={setId} jewellery={jewellery} branches={branches} close={close} />}
    </Sheet>
  );
}
function PartForm({ part, setId, jewellery, branches, close }: { part?: PartT; setId: string | null; jewellery?: boolean; branches: Opt[]; close: () => void }) {
  const [state, action, pending] = useActionState<StockResult, FormData>(savePart, undefined);
  useDone(state, close);
  return (
    <form onSubmit={keepValues(action)} noValidate>
      <input type="hidden" name="id" value={part?.id ?? ""} />
      <input type="hidden" name="setId" value={setId ?? ""} />
      <div className="form-grid">
        <label className="field"><span>Name</span><input className="input" name="name" defaultValue={part?.name} placeholder={jewellery ? "Earrings (gold)" : "Headpiece (crown)"} autoFocus /></label>
        <label className="field"><span>Code (on QR labels)</span><input className="input" name="code" defaultValue={part?.code} placeholder={jewellery ? "EAR" : "HEAD"} style={{ textTransform: "uppercase" }} /></label>
        <label className="field"><span>Type</span>
          <select className="input" name="kind" defaultValue={part?.kind ?? (jewellery ? "jewellery" : "costume")}>
            <option value="costume">Costume piece</option>
            <option value="jewellery">Jewellery</option>
          </select>
        </label>
        {setId ? (
          <label className="field"><span>Pieces in one full set</span><input className="input" name="qtyPerSet" type="number" min={1} defaultValue={part?.qtyPerSet ?? 1} /></label>
        ) : (
          <input type="hidden" name="qtyPerSet" value="1" />
        )}
        <label className="field"><span>Replacement value (Rs.)</span><input className="input" name="valueCents" inputMode="decimal" defaultValue={rs(part?.valueCents)} placeholder="Charged if lost" /></label>
        <label className="field"><span>Rent per day (Rs.)</span><input className="input" name="rentPerDayCents" inputMode="decimal" defaultValue={rs(part?.rentPerDayCents)} placeholder="Suggested on bills" /></label>
        <div className="field full"><span>Photo (optional — the set photo is used if empty)</span><PhotoInput initial={part?.photoId} /></div>
      </div>
      {!part && <LabelScan branches={branches} />}
      <Err state={state} />
      <Foot close={close} pending={pending} label={part ? "Save piece" : "Add piece"} />
    </form>
  );
}

/**
 * Optional part of "new piece": scan the labels already stuck on pieces of this type,
 * so they are in stock as soon as the piece type is saved.
 */
function LabelScan({ branches }: { branches: Opt[] }) {
  const [open, setOpen] = useState(false);
  const [codes, setCodes] = useState<string[]>([]);
  const [typed, setTyped] = useState("");
  const [msg, setMsg] = useState<{ text: string; err?: boolean } | null>(null);
  async function add(raw: string) {
    const c = raw.trim().toUpperCase();
    if (!c) return;
    setOpen(true);
    if (codes.includes(c)) return setMsg({ text: `${c} is already on the list`, err: true });
    try {
      const r = await checkLabel(c);
      if (r.status === "free") {
        setCodes((x) => [...x, c]);
        setMsg({ text: `${c} added` });
      } else if (r.status === "used") setMsg({ text: `${c} is already on a piece${r.piece ? ` (${r.piece})` : ""}`, err: true });
      else if (r.status === "void") setMsg({ text: `${c} was replaced and can't be used again`, err: true });
      else setMsg({ text: `${c} is not one of our blank labels`, err: true });
    } catch {
      setMsg({ text: "Could not check the label. Check the internet and scan again.", err: true });
    }
  }
  useScanner((c) => add(c));
  return (
    <div className="label-scan">
      <input type="hidden" name="labels" value={JSON.stringify(codes)} />
      <button type="button" className="label-scan-head" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        <span>
          <strong>Scan stuck QR labels</strong> <em>optional</em>
          <small>{codes.length ? `${codes.length} label${codes.length > 1 ? "s" : ""} ready to go on pieces of this type` : "Already stuck labels on these pieces? Scan them now and they go straight into stock."}</small>
        </span>
        <b aria-hidden>{open ? "−" : "+"}</b>
      </button>
      {open && (
        <div className="label-scan-body">
          <div style={{ display: "flex", gap: 8 }}>
            <input
              className="input"
              value={typed}
              onChange={(e) => setTyped(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  add(typed);
                  setTyped("");
                }
              }}
              placeholder="Scan with the QR scanner, or type DK-000123 and press Enter"
              aria-label="Label code"
            />
          </div>
          {msg && <p className={`meta ${msg.err ? "bad-text" : ""}`} role="status" style={{ margin: "8px 0 0" }}>{msg.text}</p>}
          {codes.length > 0 && (
            <div className="code-chips">
              {codes.map((c) => (
                <button key={c} type="button" className="chip" onClick={() => setCodes((x) => x.filter((y) => y !== c))} title="Remove">{c} ×</button>
              ))}
            </div>
          )}
          <div className="form-grid" style={{ marginTop: 10 }}>
            {branches.length > 1 ? (
              <label className="field"><span>Kept at branch</span>
                <select className="input" name="branchId" defaultValue="">
                  <option value="" disabled>Pick the branch</option>
                  {branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
                </select>
              </label>
            ) : (
              <input type="hidden" name="branchId" value={branches[0]?.id ?? ""} />
            )}
            <label className="field"><span>Cost of each piece (Rs.)</span><input className="input" name="labelCost" inputMode="decimal" placeholder="Optional" /></label>
          </div>
        </div>
      )}
    </div>
  );
}

/** Delete with a confirm step. The server refuses while pieces of it are in the stock records. */
export function DeleteStock({ kind, id, name, detail, after }: { kind: "category" | "set" | "part"; id: string; name: string; detail?: string; after?: string }) {
  const what = kind === "part" ? "piece type" : kind;
  return (
    <Sheet trigger="Delete" title={`Delete ${name}?`} className="btn ghost sm danger-link">
      {(close) => <DeleteForm kind={kind} id={id} what={what} detail={detail} after={after} close={close} />}
    </Sheet>
  );
}
function DeleteForm({ kind, id, what, detail, after, close }: { kind: string; id: string; what: string; detail?: string; after?: string; close: () => void }) {
  const [state, action, pending] = useActionState<StockResult, FormData>(deleteStock, undefined);
  const router = useRouter();
  useEffect(() => {
    if (state?.ok) {
      close();
      if (after) router.push(after);
      else router.refresh();
    }
  }, [state, close, router, after]);
  return (
    <form onSubmit={keepValues(action)} noValidate>
      <input type="hidden" name="kind" value={kind} />
      <input type="hidden" name="id" value={id} />
      <p style={{ marginTop: 0 }}>This removes the {what}{detail ? ` and ${detail}` : ""}. It can&apos;t be undone.</p>
      <p className="meta">If any piece of it is already in stock (with a QR code), it can&apos;t be deleted. Retire those pieces instead, so the rent history stays.</p>
      <Err state={state} />
      <div className="form-foot">
        <button type="button" className="btn ghost" onClick={close}>Keep it</button>
        <button className="btn danger" disabled={pending}>{pending ? "Deleting…" : `Delete ${what}`}</button>
      </div>
    </form>
  );
}

// ---------------- item status ----------------
const STATUS_OPTS: Record<string, [string, string][]> = {
  in_stock: [["damaged", "Needs repair"], ["retired", "Retire (no longer rented)"], ["lost", "Mark lost"]],
  damaged: [["in_stock", "Repaired — back in stock"], ["retired", "Retire"]],
  lost: [["in_stock", "Found — back in stock"], ["retired", "Retire"]],
  retired: [["in_stock", "Back in stock"]],
};
export function ItemStatusSheet({ id, code, status }: { id: string; code: string; status: string }) {
  const opts = STATUS_OPTS[status];
  if (!opts) return null;
  return (
    <Sheet trigger="Change" title={`Change ${code}`} className="btn ghost sm">
      {(close) => <ItemStatusForm id={id} opts={opts} close={close} />}
    </Sheet>
  );
}
function ItemStatusForm({ id, opts, close }: { id: string; opts: [string, string][]; close: () => void }) {
  const [state, action, pending] = useActionState<StockResult, FormData>(setItemStatus, undefined);
  useDone(state, close);
  return (
    <form onSubmit={keepValues(action)} noValidate>
      <input type="hidden" name="id" value={id} />
      <div className="checks" style={{ display: "grid", gap: 8 }}>
        {opts.map(([v, l], i) => (
          <label key={v} className="check"><input type="radio" name="status" value={v} defaultChecked={i === 0} /> {l}</label>
        ))}
      </div>
      <label className="field" style={{ marginTop: 12 }}><span>Note</span><input className="input" name="note" placeholder="e.g. Torn sleeve, sent to tailor" /></label>
      <Err state={state} />
      <Foot close={close} pending={pending} label="Save" />
    </form>
  );
}
