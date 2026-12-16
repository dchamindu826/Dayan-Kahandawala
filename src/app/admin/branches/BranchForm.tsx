"use client";

import { useActionState, useEffect } from "react";
import { keepValues } from "@/lib/keep-form";
import Sheet from "@/components/Sheet";
import { saveBranch, type FormResult } from "../actions";

type Branch = { id: string; name: string; address: string; phone: string; hasPos: boolean; hasClasses: boolean };

export function BranchSheet({ branch }: { branch?: Branch }) {
  return (
    <Sheet trigger={branch ? "Edit" : "+ Add branch"} title={branch ? `Edit ${branch.name}` : "Add branch"} className={branch ? "btn ghost sm" : "btn"}>
      {(close) => <BranchForm branch={branch} close={close} />}
    </Sheet>
  );
}

function BranchForm({ branch, close }: { branch?: Branch; close: () => void }) {
  const [state, action, pending] = useActionState<FormResult, FormData>(saveBranch, undefined);
  useEffect(() => {
    if (state?.ok) close();
  }, [state, close]);
  return (
    <form onSubmit={keepValues(action)} noValidate>
      {branch && <input type="hidden" name="id" value={branch.id} />}
      <div className="form-grid">
        <label className="field">
          <span>Branch name</span>
          <input className="input" name="name" defaultValue={branch?.name} autoFocus />
        </label>
        <label className="field">
          <span>Phone</span>
          <input className="input" name="phone" type="tel" defaultValue={branch?.phone} />
        </label>
        <label className="field full">
          <span>Address</span>
          <input className="input" name="address" defaultValue={branch?.address} />
        </label>
        <div className="checks full">
          <label className="check">
            <input type="checkbox" name="hasPos" defaultChecked={branch?.hasPos ?? false} /> Costume POS here
          </label>
          <label className="check">
            <input type="checkbox" name="hasClasses" defaultChecked={branch?.hasClasses ?? true} /> Classes here
          </label>
        </div>
      </div>
      {state?.error && <div className="alert" style={{ marginTop: 12 }}>{state.error}</div>}
      <div className="form-foot">
        <button type="button" className="btn ghost" onClick={close}>Cancel</button>
        <button className="btn" disabled={pending}>{pending ? "Saving…" : "Save branch"}</button>
      </div>
    </form>
  );
}
