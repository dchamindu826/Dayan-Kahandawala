"use client";

import { useActionState } from "react";
import { keepValues } from "@/lib/keep-form";
import { changePassword } from "../../login/actions";

export default function PasswordForm({ first }: { first?: boolean }) {
  const [state, action, pending] = useActionState(changePassword, undefined);
  return (
    <form onSubmit={keepValues(action)} className="login-form" noValidate>
      <label className="field">
        <span>{first ? "One-time password from the admin" : "Current password"}</span>
        <input className="input" type="password" name="current" autoComplete="current-password" autoFocus placeholder={first ? "e.g. kandy-4821-ves" : undefined} />
      </label>
      <label className="field">
        <span>New password</span>
        <input className="input" type="password" name="next" autoComplete="new-password" minLength={8} />
      </label>
      <label className="field">
        <span>New password again</span>
        <input className="input" type="password" name="confirm" autoComplete="new-password" />
      </label>
      {state?.error && <div className="alert" role="alert">{state.error}</div>}
      <button className="btn" disabled={pending}>{pending ? "Saving…" : "Save password"}</button>
    </form>
  );
}
