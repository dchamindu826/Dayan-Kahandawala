"use client";

import { useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { useScanner } from "@/components/pos/useScanner";
import AllocateLabel from "@/components/pos/AllocateLabel";

/** Search the stock hub by name or code. A QR scan anywhere on the page searches for that code. */
export default function StockSearch({ q, label }: { q: string; label: string | null; branches?: { id: string; name: string }[] }) {
  const router = useRouter();
  const path = usePathname();
  const [text, setText] = useState(q);
  const [open, setOpen] = useState<string | null>(label);
  const go = (v: string) => router.push(v.trim() ? `${path}?q=${encodeURIComponent(v.trim())}` : path);
  useScanner((c) => {
    setText(c);
    go(c);
  });
  return (
    <>
      <form
        className="stock-search"
        role="search"
        onSubmit={(e) => {
          e.preventDefault();
          go(text);
        }}
      >
        <input className="input" type="search" value={text} onChange={(e) => setText(e.target.value)} placeholder="Search sets, pieces or codes, or scan a QR label" aria-label="Search stock" />
        <button className="btn ghost">Search</button>
        {q && <button type="button" className="btn ghost" onClick={() => { setText(""); go(""); }}>Clear</button>}
      </form>
      {label && !open && (
        <div className="found-piece card glass">
          <span><code>{label}</code> is a blank label that is not on any piece yet.</span>
          <button type="button" className="btn sm" style={{ marginLeft: "auto" }} onClick={() => setOpen(label)}>Put it on a piece</button>
        </div>
      )}
      {open && <AllocateLabel key={open} code={open} onClose={() => setOpen(null)} onDone={() => router.refresh()} />}
    </>
  );
}
