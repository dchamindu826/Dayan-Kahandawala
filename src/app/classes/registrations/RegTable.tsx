"use client";

import { useActionState, useEffect, useMemo, useState, startTransition } from "react";
import { REG_FIELDS } from "@/lib/classes/registrations";
import { addAsStudents, saveRegistrations, setRegistrationStatus, type RegResult } from "./actions";

type Opt = { id: string; name: string };
type Row = {
  id: string;
  source: string;
  data: Record<string, string>;
  raw: Record<string, string>;
  branchId: string | null;
  classId: string | null;
  code: string | null;
  dupe: string | null;
  when: string;
};

const MAIN = REG_FIELDS.filter((f) => "main" in f && f.main);
const MORE = REG_FIELDS.filter((f) => !("main" in f && f.main));
const SOURCE: Record<string, string> = { form: "Google Form", excel: "Excel", manual: "Typed in" };

/**
 * The registrations inbox: an editable table. Edit any cell, pick the branch and class,
 * then save the changes or add the ticked rows as students.
 */
export default function RegTable({ tab, rows: initial, branches, classes }: { tab: string; rows: Row[]; branches: Opt[]; classes: (Opt & { branchId: string })[] }) {
  const [rows, setRows] = useState(initial);
  const [dirty, setDirty] = useState<Set<string>>(new Set());
  const [ticked, setTicked] = useState<Set<string>>(new Set());
  const [open, setOpen] = useState<string | null>(null);
  const [saveState, saveAction, saving] = useActionState<RegResult, FormData>(saveRegistrations, undefined);
  const [addState, addAction, adding] = useActionState<RegResult, FormData>(addAsStudents, undefined);
  const [moveState, moveAction, moving] = useActionState<RegResult, FormData>(setRegistrationStatus, undefined);
  const editable = tab === "new";
  // Fresh rows from the server (after a save or add): every edit was sent with that action
  useEffect(() => {
    setRows(initial);
    setDirty(new Set());
    setTicked((t) => new Set([...t].filter((id) => initial.some((r) => r.id === id))));
  }, [initial]);
  const failed = useMemo(() => new Map((addState?.failed ?? []).map((f) => [f.id, f.error])), [addState]);

  const edit = (id: string, patch: Partial<Pick<Row, "branchId" | "classId">> & { field?: [string, string] }) => {
    setRows((rs) =>
      rs.map((r) => {
        if (r.id !== id) return r;
        const next = { ...r, ...("branchId" in patch ? { branchId: patch.branchId ?? null, classId: null } : {}), ...("classId" in patch ? { classId: patch.classId ?? null } : {}) };
        if (patch.field) next.data = { ...r.data, [patch.field[0]]: patch.field[1] };
        return next;
      }),
    );
    setDirty((d) => new Set(d).add(id));
  };
  const payload = () => JSON.stringify(rows.filter((r) => dirty.has(r.id)).map((r) => ({ id: r.id, data: r.data, branchId: r.branchId, classId: r.classId })));
  const send = (action: (fd: FormData) => void, ids: string[], extra?: Record<string, string>) => {
    const fd = new FormData();
    fd.set("rows", payload());
    ids.forEach((id) => fd.append("ids", id));
    Object.entries(extra ?? {}).forEach(([k, v]) => fd.set(k, v));
    startTransition(() => action(fd));
  };
  const all = rows.length > 0 && ticked.size === rows.length;
  const toggle = (id: string) => setTicked((t) => {
    const n = new Set(t);
    if (n.has(id)) n.delete(id);
    else n.add(id);
    return n;
  });
  const msg = addState?.created ? `${addState.created} added as student${addState.created > 1 ? "s" : ""}${addState.failed?.length ? `. ${addState.failed.length} need fixing (marked in red).` : "."}` : saveState?.message;
  const err = addState?.error || saveState?.error || moveState?.error;
  const busy = saving || adding || moving;

  if (!rows.length) {
    return (
      <div className="empty glass">
        <strong>{tab === "new" ? "The inbox is empty" : "Nothing here yet"}</strong>
        {tab === "new" && <p>New answers from the Google Form arrive here by themselves once it is connected. You can also upload an Excel or CSV file of registrations.</p>}
      </div>
    );
  }

  return (
    <div className="reg-wrap">
      <div className="reg-bar">
        <span className="meta">{ticked.size ? `${ticked.size} ticked` : `${rows.length} registration${rows.length > 1 ? "s" : ""}`}{dirty.size ? ` · ${dirty.size} edited, not saved yet` : ""}</span>
        {editable ? (
          <>
            <button type="button" className="btn ghost sm" disabled={busy || !dirty.size} onClick={() => send(saveAction, [])}>{saving ? "Saving…" : "Save changes"}</button>
            <button type="button" className="btn ghost sm" disabled={busy || !ticked.size} onClick={() => send(moveAction, [...ticked], { to: "dismissed" })}>Move out</button>
            <button type="button" className="btn sm" disabled={busy || !ticked.size} onClick={() => send(addAction, [...ticked])}>{adding ? "Adding…" : `Add ${ticked.size || ""} as students`}</button>
          </>
        ) : tab === "dismissed" ? (
          <button type="button" className="btn ghost sm" disabled={busy || !ticked.size} onClick={() => send(moveAction, [...ticked], { to: "new" })}>Back to inbox</button>
        ) : null}
      </div>
      {(msg || err) && <div className={`alert ${err ? "" : "ok"}`} role="status" style={{ marginBottom: 10 }}>{err || msg}</div>}
      <div className="card glass reg-table-card">
        <table className="tbl reg-table">
          <thead>
            <tr>
              {tab !== "saved" && <th className="tick"><input type="checkbox" aria-label="Tick all" checked={all} onChange={() => setTicked(all ? new Set() : new Set(rows.map((r) => r.id)))} /></th>}
              {MAIN.map((f) => <th key={f.key}>{f.label}</th>)}
              <th>Branch</th>
              <th>Class</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => {
              const bad = failed.get(r.id);
              const cls = classes.filter((c) => c.branchId === r.branchId);
              return (
                <FragmentRow key={r.id}>
                  <tr className={`${bad ? "bad" : ""} ${dirty.has(r.id) ? "edited" : ""}`}>
                    {tab !== "saved" && <td className="tick"><input type="checkbox" aria-label={`Tick ${r.data.name ?? ""}`} checked={ticked.has(r.id)} onChange={() => toggle(r.id)} /></td>}
                    {MAIN.map((f) => (
                      <td key={f.key}>
                        {editable ? (
                          <input className="cell" value={r.data[f.key] ?? ""} onChange={(e) => edit(r.id, { field: [f.key, e.target.value] })} aria-label={f.label} />
                        ) : (
                          <span className="cell-ro">{r.data[f.key] || "—"}</span>
                        )}
                      </td>
                    ))}
                    <td>
                      {editable ? (
                        <select className="cell" value={r.branchId ?? ""} onChange={(e) => edit(r.id, { branchId: e.target.value || null })} aria-label="Branch">
                          <option value="">Pick…</option>
                          {branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
                        </select>
                      ) : (
                        <span className="cell-ro">{branches.find((b) => b.id === r.branchId)?.name ?? "—"}</span>
                      )}
                    </td>
                    <td>
                      {editable ? (
                        <select className="cell" value={r.classId ?? ""} onChange={(e) => edit(r.id, { classId: e.target.value || null })} aria-label="Class" disabled={!r.branchId}>
                          <option value="">{r.branchId ? "No class yet" : "Pick branch first"}</option>
                          {cls.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                        </select>
                      ) : (
                        <span className="cell-ro">{classes.find((c) => c.id === r.classId)?.name ?? "—"}</span>
                      )}
                    </td>
                    <td className="reg-side">
                      <button type="button" className="btn ghost sm" aria-expanded={open === r.id} onClick={() => setOpen(open === r.id ? null : r.id)}>{open === r.id ? "Less" : "More"}</button>
                      <div className="meta">{SOURCE[r.source] ?? r.source} · {r.when}</div>
                      {r.code && <div className="chip">{r.code}</div>}
                    </td>
                  </tr>
                  {(bad || r.dupe) && (
                    <tr className="reg-note">
                      <td colSpan={MAIN.length + 4}>
                        {bad && <span className="bad-text">{bad}. </span>}
                        {r.dupe && <span>Same phone number as student <b>{r.dupe}</b>. Check it is not the same person.</span>}
                      </td>
                    </tr>
                  )}
                  {open === r.id && (
                    <tr className="reg-more">
                      <td colSpan={MAIN.length + 4}>
                        <div className="reg-more-grid">
                          {MORE.map((f) => (
                            <label key={f.key} className="field">
                              <span>{f.label}</span>
                              {editable ? (
                                <input className="input" value={r.data[f.key] ?? ""} onChange={(e) => edit(r.id, { field: [f.key, e.target.value] })} />
                              ) : (
                                <span className="cell-ro">{r.data[f.key] || "—"}</span>
                              )}
                            </label>
                          ))}
                        </div>
                        <details className="reg-raw">
                          <summary>Answers exactly as sent</summary>
                          <dl>{Object.entries(r.raw).map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v || "—"}</dd></div>)}</dl>
                        </details>
                      </td>
                    </tr>
                  )}
                </FragmentRow>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function FragmentRow({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
