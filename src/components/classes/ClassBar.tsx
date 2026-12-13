"use client";

import { dismissIssue, setBranch, sync } from "@/lib/classes/client/store";
import { useClasses } from "@/lib/classes/client/useClasses";
import SyncBox from "../SyncBox";

/** Sidebar box of the Class dashboard: this desk's branch and the sync state. */
export function ClassSide({ allowedBranchIds, loginUrl }: { allowedBranchIds: string[]; loginUrl: string }) {
  const v = useClasses();
  const branches = v.branches.filter((b) => b.hasClasses && (allowedBranchIds.length === 0 || allowedBranchIds.includes(b.id)));
  const last = v.lastSync ? new Date(v.lastSync).toLocaleTimeString("en-GB", { timeZone: "Asia/Colombo", hour: "2-digit", minute: "2-digit" }) : "";
  return (
    <SyncBox
      branches={branches}
      branchId={v.branchId}
      onBranch={setBranch}
      fallbackName="Front desk"
      state={{ ready: v.ready, signedOut: v.signedOut, online: v.online, syncing: v.syncing, pending: v.pending, last }}
      onSync={() => sync()}
      loginUrl={loginUrl}
    />
  );
}

/** Top of every class screen: anything the server refused or flagged. */
export function ClassIssues() {
  const v = useClasses();
  if (!v.issues.length) return null;
  return (
    <div className="no-print">
      {v.issues.map((i) => (
        <div key={i.opId} className={`alert ${i.status === "warning" ? "warn" : ""}`} style={{ marginBottom: 10, display: "flex", gap: 10, alignItems: "center" }}>
          <span style={{ flex: 1 }}><strong>{i.status === "rejected" ? "Not saved on the server: " : "Saved, but check: "}</strong>{i.label} — {i.message}</span>
          <button type="button" className="btn ghost sm" onClick={() => dismissIssue(i.opId)}>OK</button>
        </div>
      ))}
    </div>
  );
}
