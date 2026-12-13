"use client";

import { useEffect, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";

/** Button that opens a pop-up sheet. The sheet content gets a close() callback. */
export default function Sheet({
  trigger,
  title,
  className = "btn",
  children,
}: {
  trigger: ReactNode;
  title: string;
  className?: string;
  children: (close: () => void) => ReactNode;
}) {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);
  return (
    <>
      <button type="button" className={className} onClick={() => setOpen(true)}>
        {trigger}
      </button>
      {open &&
        // Rendered at the end of <body>, so a sheet is never inside another form
        createPortal(
        <div className="sheet" onMouseDown={(e) => e.target === e.currentTarget && setOpen(false)}>
          <div className="sheet-box glass" role="dialog" aria-modal aria-label={title}>
            <h2>{title}</h2>
            {children(() => setOpen(false))}
          </div>
        </div>,
          document.body,
        )}
    </>
  );
}
