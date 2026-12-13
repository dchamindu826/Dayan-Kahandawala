"use client";

import { useEffect, useState } from "react";

/**
 * Online / offline indicator for the installable apps (POS and Classes),
 * and registers the service worker for this app's scope.
 */
export default function ConnectionBadge() {
  const [online, setOnline] = useState(true);

  useEffect(() => {
    setOnline(navigator.onLine);
    const on = () => setOnline(true);
    const off = () => setOnline(false);
    window.addEventListener("online", on);
    window.addEventListener("offline", off);
    if ("serviceWorker" in navigator) {
      const scope = document.querySelector<HTMLMetaElement>('meta[name="app-scope"]')?.content || "/";
      navigator.serviceWorker.register("/sw.js", { scope }).catch(() => {});
    }
    return () => {
      window.removeEventListener("online", on);
      window.removeEventListener("offline", off);
    };
  }, []);

  return (
    <div className={`conn ${online ? "ok" : "off"}`} role="status">
      <i />
      {online ? "Online — synced" : "Offline — saving on this device"}
    </div>
  );
}
