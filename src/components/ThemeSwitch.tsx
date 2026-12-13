"use client";

import { useEffect, useState } from "react";

type Mode = "auto" | "light" | "dark";
const KEY = "dk-theme";

/** Applies a saved choice; "auto" follows the device's light or dark setting. */
export function applyTheme(mode: Mode) {
  const el = document.documentElement;
  if (mode === "auto") delete el.dataset.theme;
  else el.dataset.theme = mode;
}

/** Appearance: Auto / Light / Dark, remembered on this device. */
export default function ThemeSwitch() {
  const [mode, setMode] = useState<Mode>("auto");
  useEffect(() => {
    try {
      const saved = localStorage.getItem(KEY);
      if (saved === "light" || saved === "dark") setMode(saved);
    } catch {
      /* private mode: keep Auto */
    }
  }, []);
  const pick = (m: Mode) => {
    setMode(m);
    applyTheme(m);
    try {
      if (m === "auto") localStorage.removeItem(KEY);
      else localStorage.setItem(KEY, m);
    } catch {
      /* not saved, still applied for this page */
    }
  };
  return (
    <div className="appearance">
      <span>Appearance</span>
      <div className="mode" role="radiogroup" aria-label="Appearance">
        {(["auto", "light", "dark"] as const).map((m) => (
          <button key={m} type="button" role="radio" aria-checked={mode === m} className={mode === m ? "on" : ""} onClick={() => pick(m)}>
            {m[0].toUpperCase() + m.slice(1)}
          </button>
        ))}
      </div>
    </div>
  );
}

/** Runs before the page paints, so a dark choice never flashes light. */
export const THEME_BOOT = `try{var t=localStorage.getItem("${KEY}");if(t==="light"||t==="dark")document.documentElement.dataset.theme=t}catch(e){}`;
