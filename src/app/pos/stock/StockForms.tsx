"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { keepValues } from "@/lib/keep-form";
import { useRouter } from "next/navigation";
import Sheet from "@/components/Sheet";
import { saveCategory, savePart, saveSet, setItemStatus, type StockResult } from "./actions";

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
export function PartSheet({ part, setId, jewellery }: { part?: PartT; setId: string | null; jewellery?: boolean }) {
  const label = part ? "Edit" : jewellery ? "+ Jewellery type" : "+ Add piece";
  return (
    <Sheet trigger={label} title={part ? `Edit ${part.name}` : jewellery ? "New jewellery type" : "New piece for this set"} className={part ? "btn ghost sm" : "btn"}>
      {(close) => <PartForm part={part} setId={setId} jewellery={jewellery} close={close} />}
    </Sheet>
  );
}
function PartForm({ part, setId, jewellery, close }: { part?: PartT; setId: string | null; jewellery?: boolean; close: () => void }) {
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
      <Err state={state} />
      <Foot close={close} pending={pending} label={part ? "Save piece" : "Add piece"} />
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
