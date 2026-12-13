"use client";

import { dismissIssue, setBranch, sync } from "@/lib/classes/client/store";
import { useClasses } from "@/lib/classes/client/useClasses";

/** Branch, sync state and anything the server flagged — top of the portal and overview. */
export default function ClassBar({ allowedBranchIds, loginUrl }: { allowedBranchIds: string[]; loginUrl: string }) {
  const v = useClasses();
  const branches = v.branches.filter((b) => b.hasClasses && (allowedBranchIds.length === 0 || allowedBranchIds.includes(b.id)));
  const t = v.lastSync ? new Date(v.lastSync).toLocaleTimeString("en-GB", { timeZone: "Asia/Colombo", hour: "2-digit", minute: "2-digit" }) : "";
  return (
    <div className="no-print">
      <div className="counter-bar glass">
        {branches.length > 1 ? (
          <select className="input" value={v.branchId ?? ""} onChange={(e) => setBranch(e.target.value || null)} aria-label="Branch" style={{ height: 34, width: "auto", fontSize: 14 }}>
            <option value="" disabled>Pick this desk&apos;s branch</option>
            {branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
          </select>
        ) : (
          <span className="chip">{branches[0]?.name ?? "Front desk"}</span>
        )}
        <span className={`sync ${!v.ready ? "" : v.signedOut ? "bad" : !v.online ? "off" : v.pending ? "wait" : "ok"}`} role="status">
          <i />
          {!v.ready ? "Loading…" : v.signedOut ? "Signed out — sign in again to send changes" : !v.online ? `Offline — ${v.pending ? `${v.pending} saved on this device` : "working from this device"}` : v.syncing ? "Syncing…" : v.pending ? `${v.pending} waiting to send` : `Up to date${t ? ` · ${t}` : ""}`}
        </span>
        {v.signedOut ? <a className="btn sm" href={loginUrl}>Sign in</a> : <button type="button" className="btn ghost sm" onClick={() => sync()} disabled={v.syncing || !v.online}>Sync now</button>}
      </div>
      {v.issues.map((i) => (
        <div key={i.opId} className={`alert ${i.status === "warning" ? "warn" : ""}`} style={{ marginBottom: 10, display: "flex", gap: 10, alignItems: "center" }}>
          <span style={{ flex: 1 }}><strong>{i.status === "rejected" ? "Not saved on the server: " : "Saved, but check: "}</strong>{i.label} — {i.message}</span>
          <button type="button" className="btn ghost sm" onClick={() => dismissIssue(i.opId)}>OK</button>
        </div>
      ))}
    </div>
  );
}
