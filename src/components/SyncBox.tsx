"use client";

type State = { ready: boolean; signedOut: boolean; online: boolean; syncing: boolean; pending: number; last: string };

/** Branch picker and sync state, shown in the sidebar of the POS and the Class dashboard. */
export default function SyncBox({
  branches,
  branchId,
  onBranch,
  fallbackName,
  state: s,
  onSync,
  loginUrl,
}: {
  branches: { id: string; name: string }[];
  branchId: string | null;
  onBranch: (id: string | null) => void;
  fallbackName: string;
  state: State;
  onSync: () => void;
  loginUrl: string;
}) {
  const n = s.pending;
  const text = !s.ready
    ? "Loading…"
    : s.signedOut
      ? "Signed out — sign in again to send changes"
      : !s.online
        ? `Offline — ${n ? `${n} change${n > 1 ? "s" : ""} saved on this device` : "working from this device"}`
        : s.syncing
          ? "Syncing…"
          : n
            ? `${n} change${n > 1 ? "s" : ""} waiting to send`
            : `Up to date${s.last ? ` · ${s.last}` : ""}`;
  return (
    <div className="branchbox counter-bar no-print">
      <label htmlFor="side-branch">Branch</label>
      {branches.length > 1 ? (
        <select id="side-branch" className="input" value={branchId ?? ""} onChange={(e) => onBranch(e.target.value || null)}>
          <option value="" disabled>Choose branch</option>
          {branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
        </select>
      ) : (
        <div className="branch-name">{branches[0]?.name ?? fallbackName}</div>
      )}
      <div className="syncrow">
        <span className={`sync ${!s.ready ? "" : s.signedOut ? "bad" : !s.online ? "off" : n ? "wait" : "ok"}`} role="status">
          <i />
          {text}
        </span>
        {s.signedOut ? (
          <a className="btn sm" href={loginUrl}>Sign in</a>
        ) : (
          <button type="button" className="linkbtn" onClick={onSync} disabled={s.syncing || !s.online}>Sync now</button>
        )}
      </div>
    </div>
  );
}
