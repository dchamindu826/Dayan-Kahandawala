"use client";

import { useActionState, useEffect } from "react";
import { keepValues } from "@/lib/keep-form";
import Sheet from "@/components/Sheet";
import { deleteRole, saveRole, type FormResult } from "../actions";

type Group = { key: string; label: string; perms: { key: string; label: string }[] };
type Role = { id: string; name: string; description: string; permissions: string[] };

export function RoleSheet({ groups, role }: { groups: Group[]; role?: Role }) {
  return (
    <Sheet trigger={role ? "Edit" : "+ New role"} title={role ? `Edit role — ${role.name}` : "New role"} className={role ? "btn ghost sm" : "btn"}>
      {(close) => <RoleForm groups={groups} role={role} close={close} />}
    </Sheet>
  );
}

function RoleForm({ groups, role, close }: { groups: Group[]; role?: Role; close: () => void }) {
  const [state, action, pending] = useActionState<FormResult, FormData>(saveRole, undefined);
  useEffect(() => {
    if (state?.ok) close();
  }, [state, close]);

  return (
    <form onSubmit={keepValues(action)} noValidate>
      {role && <input type="hidden" name="id" value={role.id} />}
      <div className="form-grid">
        <label className="field">
          <span>Role name</span>
          <input className="input" name="name" defaultValue={role?.name} autoFocus />
        </label>
        <label className="field">
          <span>Description</span>
          <input className="input" name="description" defaultValue={role?.description} />
        </label>
      </div>
      {groups.map((g) => (
        <fieldset key={g.key} style={{ border: 0, padding: 0, margin: "16px 0 0" }}>
          <legend style={{ fontWeight: 700, fontSize: 14, marginBottom: 8 }}>{g.label}</legend>
          <div className="checks">
            {g.perms.map((p) => (
              <label key={p.key} className="check">
                <input type="checkbox" name="permissions" value={p.key} defaultChecked={role?.permissions.includes(p.key)} /> {p.label}
              </label>
            ))}
          </div>
        </fieldset>
      ))}
      {state?.error && <div className="alert" style={{ marginTop: 12 }}>{state.error}</div>}
      <div className="form-foot">
        <button type="button" className="btn ghost" onClick={close}>Cancel</button>
        <button className="btn" disabled={pending}>{pending ? "Saving…" : "Save role"}</button>
      </div>
    </form>
  );
}

export function DeleteRole({ id, name }: { id: string; name: string }) {
  return (
    <Sheet trigger="Delete" title={`Delete role — ${name}?`} className="btn ghost sm">
      {(close) => <DeleteForm id={id} close={close} />}
    </Sheet>
  );
}

function DeleteForm({ id, close }: { id: string; close: () => void }) {
  const [state, action, pending] = useActionState<FormResult, FormData>(deleteRole, undefined);
  useEffect(() => {
    if (state?.ok) close();
  }, [state, close]);
  return (
    <form onSubmit={keepValues(action)}>
      <input type="hidden" name="id" value={id} />
      <p style={{ marginTop: 0, color: "var(--muted)" }}>This role has no users. Deleting it cannot be undone.</p>
      {state?.error && <div className="alert">{state.error}</div>}
      <div className="form-foot">
        <button type="button" className="btn ghost" onClick={close}>Cancel</button>
        <button className="btn danger" disabled={pending}>Delete</button>
      </div>
    </form>
  );
}
