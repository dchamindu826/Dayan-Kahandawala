"use client";

import { useEffect, useState } from "react";
import PunchIn from "./PunchIn";
import PunchOut from "./PunchOut";

/** Switches between issue and return without a server round trip (works offline). */
export default function PunchTabs({ canOut, canIn, initial, bill }: { canOut: boolean; canIn: boolean; initial: "out" | "in"; bill?: string }) {
  const [tab, setTab] = useState(initial);
  useEffect(() => {
    // Offline the page may open from the saved copy without the ?tab= part
    const q = new URLSearchParams(location.search);
    if (q.get("tab") === "in" && canIn) setTab("in");
  }, [canIn]);
  const go = (t: "out" | "in") => {
    setTab(t);
    const u = new URL(location.href);
    if (t === "in") u.searchParams.set("tab", "in");
    else u.searchParams.delete("tab");
    u.searchParams.delete("bill");
    history.replaceState(history.state, "", u);
  };
  return (
    <>
      <div className="tabs2">
        {canOut && <button type="button" className={tab === "out" ? "on" : ""} onClick={() => go("out")}>Punch out — issue</button>}
        {canIn && <button type="button" className={tab === "in" ? "on" : ""} onClick={() => go("in")}>Punch in — return</button>}
      </div>
      {tab === "out" && canOut ? <PunchOut /> : <PunchIn initialBill={bill ?? (typeof location !== "undefined" ? new URLSearchParams(location.search).get("bill") ?? undefined : undefined)} />}
    </>
  );
}
