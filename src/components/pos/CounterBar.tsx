"use client";

import { dismissIssue, setBranch, sync } from "@/lib/pos/client/store";
import { usePos } from "@/lib/pos/client/usePos";
import { fmtTime } from "@/lib/pos/client/derive";
import SyncBox from "../SyncBox";

/** Sidebar box of the POS: this counter's branch and the sync state. */
export function CounterSide({ allowedBranchIds, loginUrl }: { allowedBranchIds: string[]; loginUrl: string }) {
  const v = usePos();
  const branches = v.branches.filter((b) => allowedBranchIds.length === 0 || allowedBranchIds.includes(b.id));
  return (
    <SyncBox
      branches={branches}
      branchId={v.branchId}
      onBranch={setBranch}
      fallbackName="Main counter"
      state={{ ready: v.ready, signedOut: v.signedOut, online: v.online, syncing: v.syncing, pending: v.pending, last: v.lastSync ? fmtTime(v.lastSync) : "" }}
      onSync={() => sync()}
      loginUrl={loginUrl}
    />
  );
}

/** Top of every POS screen: anything the server refused or flagged. */
export function CounterIssues() {
  const v = usePos();
  if (!v.issues.length) return null;
  return (
    <div className="no-print">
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
