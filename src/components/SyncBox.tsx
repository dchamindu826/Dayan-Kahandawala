"use client";

type State = { ready: boolean; signedOut: boolean; online: boolean; syncing: boolean; pending: number; last: string };

/** Branch picker and sync state, a slim card at the top of every POS and Class dashboard screen. */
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
          <button type="button" className="btn ghost sm syncbtn" onClick={onSync} disabled={s.syncing || !s.online}>
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden className={s.syncing ? "spin" : undefined}><path d="M21 12a9 9 0 0 1-15.5 6.2M3 12A9 9 0 0 1 18.5 5.8" /><path d="M21 4v5h-5M3 20v-5h5" /></svg>
            Sync now
          </button>
        )}
      </div>
    </div>
  );
}
