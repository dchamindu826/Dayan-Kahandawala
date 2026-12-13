"use client";

import { dismissIssue, setBranch, sync } from "@/lib/pos/client/store";
import { usePos } from "@/lib/pos/client/usePos";
import { fmtTime } from "@/lib/pos/client/derive";

/** Top of every POS screen: branch, sync state, and anything the server refused. */
export default function CounterBar({ allowedBranchIds, loginUrl }: { allowedBranchIds: string[]; loginUrl: string }) {
  const v = usePos();
  const branches = v.branches.filter((b) => allowedBranchIds.length === 0 || allowedBranchIds.includes(b.id));
  return (
    <div className="no-print">
      <div className="counter-bar glass">
        {branches.length > 1 ? (
          <select className="input" value={v.branchId ?? ""} onChange={(e) => setBranch(e.target.value || null)} aria-label="Branch" style={{ height: 34, width: "auto", fontSize: 14 }}>
            <option value="" disabled>Pick this counter&apos;s branch</option>
            {branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
          </select>
        ) : (
          <span className="chip">{branches[0]?.name ?? "Main counter"}</span>
        )}
        <span className={`sync ${!v.ready ? "" : v.signedOut ? "bad" : !v.online ? "off" : v.pending ? "wait" : "ok"}`} role="status">
          <i />
          {!v.ready
            ? "Loading…"
            : v.signedOut
              ? "Signed out — sign in again to send changes"
              : !v.online
                ? `Offline — ${v.pending ? `${v.pending} change${v.pending > 1 ? "s" : ""} saved on this device` : "working from this device"}`
                : v.syncing
                  ? "Syncing…"
                  : v.pending
                    ? `${v.pending} change${v.pending > 1 ? "s" : ""} waiting to send`
                    : `Up to date${v.lastSync ? ` · ${fmtTime(v.lastSync)}` : ""}`}
        </span>
        {v.signedOut ? (
          <a className="btn sm" href={loginUrl}>Sign in</a>
        ) : (
          <button type="button" className="btn ghost sm" onClick={() => sync()} disabled={v.syncing || !v.online}>Sync now</button>
        )}
      </div>
      {v.issues.map((i) => (
        <div key={i.opId} className={`alert ${i.status === "warning" ? "warn" : ""}`} style={{ marginBottom: 10, display: "flex", gap: 10, alignItems: "center" }}>
          <span style={{ flex: 1 }}>
            <strong>{i.status === "rejected" ? "Not saved on the server: " : "Saved, but check: "}</strong>
            {i.label} — {i.message}
          </span>
          <button type="button" className="btn ghost sm" onClick={() => dismissIssue(i.opId)}>OK</button>
        </div>
      ))}
    </div>
  );
}
