"use client";

import { useEffect } from "react";
import { start } from "@/lib/classes/client/store";

export default function ClassProvider({ userId, branchIds, pages }: { userId: string; branchIds: string[]; pages: string[] }) {
  useEffect(() => {
    start({ userId, branchIds });
    if ("serviceWorker" in navigator) {
      const assets = performance.getEntriesByType("resource").map((e) => new URL(e.name).pathname).filter((p) => p.startsWith("/_next/static/"));
      navigator.serviceWorker.ready.then((reg) => reg.active?.postMessage({ type: "precache", urls: pages, assets })).catch(() => {});
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId]);
  return null;
}
