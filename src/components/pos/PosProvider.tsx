"use client";

import { useEffect } from "react";
import { start } from "@/lib/pos/client/store";

/**
 * Starts the offline store for the signed-in user and asks the service worker to
 * keep a copy of every counter screen, so they open with no internet.
 */
export default function PosProvider({ userId, branchIds, pages }: { userId: string; branchIds: string[]; pages: string[] }) {
  useEffect(() => {
    start({ userId, branchIds });
    if ("serviceWorker" in navigator) {
      // Files this page already loaded (before the service worker was in charge)
      const assets = performance
        .getEntriesByType("resource")
        .map((e) => new URL(e.name).pathname)
        .filter((p) => p.startsWith("/_next/static/"));
      navigator.serviceWorker.ready.then((reg) => reg.active?.postMessage({ type: "precache", urls: pages, assets })).catch(() => {});
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId]);
  return null;
}
