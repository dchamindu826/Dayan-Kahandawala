"use client";

import { useActionState, useEffect, useState } from "react";
import { keepValues } from "@/lib/keep-form";
import Sheet from "@/components/Sheet";
import { createUser, resetPassword, updateUser, type FormResult } from "../actions";

type Opt = { id: string; name: string };
type EditUser = { id: string; name: string; phone: string; roleId: string; active: boolean; branchIds: string[] };

export function UserSheet({ roles, branches, user }: { roles: Opt[]; branches: Opt[]; user?: EditUser }) {
  return (
    <Sheet trigger={user ? "Edit" : "+ Add user"} title={user ? `Edit ${user.name}` : "Add user"} className={user ? "btn ghost sm" : "btn"}>
      {(close) => <UserForm roles={roles} branches={branches} user={user} close={close} />}
    </Sheet>
  );
}

function UserForm({ roles, branches, user, close }: { roles: Opt[]; branches: Opt[]; user?: EditUser; close: () => void }) {
  const [state, action, pending] = useActionState<FormResult, FormData>(user ? updateUser : createUser, undefined);
  useEffect(() => {
    if (state?.ok && user) close();
  }, [state, user, close]);

  if (state?.tempPassword) return <TempPassword state={state} close={close} />;

  return (
    <form onSubmit={keepValues(action)} noValidate>
      {user && <input type="hidden" name="id" value={user.id} />}
      <div className="form-grid">
        <label className="field full">
          <span>Full name</span>
          <input className="input" name="name" defaultValue={user?.name} autoFocus />
        </label>
        <label className="field">
          <span>Mobile number (login)</span>
          <input className="input" name="phone" type="tel" placeholder="07X XXX XXXX" defaultValue={user?.phone} />
        </label>
        <label className="field">
          <span>Role</span>
          <select className="input" name="roleId" defaultValue={user?.roleId ?? ""}>
            <option value="" disabled>
              Pick a role
            </option>
            {roles.map((r) => (
              <option key={r.id} value={r.id}>
                {r.name}
              </option>
            ))}
          </select>
        </label>
        {branches.length > 0 && (
          <div className="field full">
            <span>Branches (leave empty for all)</span>
            <div className="checks">
              {branches.map((b) => (
                <label key={b.id} className="check">
                  <input type="checkbox" name="branchIds" value={b.id} defaultChecked={user?.branchIds.includes(b.id)} /> {b.name}
                </label>
              ))}
            </div>
          </div>
        )}
        {user && (
          <label className="check full" style={{ width: "fit-content" }}>
            <input type="checkbox" name="active" defaultChecked={user.active} /> Account active
          </label>
        )}
      </div>
      {state?.error && <div className="alert" style={{ marginTop: 12 }}>{state.error}</div>}
      <div className="form-foot">
        <button type="button" className="btn ghost" onClick={close}>Cancel</button>
        <button className="btn" disabled={pending}>{pending ? "Saving…" : user ? "Save" : "Create user"}</button>
      </div>
    </form>
  );
}

export function ResetSheet({ id, name }: { id: string; name: string }) {
  return (
    <Sheet trigger="Reset password" title={`Reset password — ${name}`} className="btn ghost sm">
      {(close) => <ResetForm id={id} close={close} />}
    </Sheet>
  );
}

function ResetForm({ id, close }: { id: string; close: () => void }) {
  const [state, action, pending] = useActionState<FormResult, FormData>(resetPassword, undefined);
  if (state?.tempPassword) return <TempPassword state={state} close={close} />;
  return (
    <form onSubmit={keepValues(action)}>
      <input type="hidden" name="id" value={id} />
      <p style={{ marginTop: 0, color: "var(--muted)" }}>
        A new one-time password will be made. They will be signed out everywhere and must pick their own password on next sign in.
      </p>
      {state?.error && <div className="alert">{state.error}</div>}
      <div className="form-foot">
        <button type="button" className="btn ghost" onClick={close}>Cancel</button>
        <button className="btn danger" disabled={pending}>{pending ? "Resetting…" : "Reset password"}</button>
      </div>
    </form>
  );
}

function TempPassword({ state, close }: { state: NonNullable<FormResult>; close: () => void }) {
  const [copied, setCopied] = useState(false);
  return (
    <div>
      <div className="alert ok">{state.message}</div>
      <p style={{ color: "var(--muted)", marginBottom: 6 }}>One-time password (shown only now — give it to the user). On first sign-in they type it once more and then pick their own password.</p>
      <div style={{ fontSize: 24, fontWeight: 700, letterSpacing: ".04em", padding: "14px 16px", borderRadius: 12, background: "var(--field)", border: "1px dashed var(--brand-2)", userSelect: "all" }}>
        {state.tempPassword}
      </div>
      <div className="form-foot">
        <button type="button" className="btn ghost" onClick={() => navigator.clipboard?.writeText(state.tempPassword!).then(() => setCopied(true))}>{copied ? "Copied" : "Copy"}</button>
        <button type="button" className="btn" onClick={close}>Done</button>
      </div>
    </div>
  );
}
