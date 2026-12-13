"use client";

import { useActionState, useState } from "react";
import { login } from "./actions";

export default function LoginForm({ next }: { next: string }) {
  const [state, action, pending] = useActionState(login, undefined);
  const [show, setShow] = useState(false);

  return (
    <form action={action} className="login-form" noValidate>
      <input type="hidden" name="next" value={next} />
      <label className="field">
        <span>Mobile number</span>
        <input
          className="input"
          name="phone"
          type="tel"
          inputMode="tel"
          autoComplete="username"
          placeholder="07X XXX XXXX"
          defaultValue={state?.phone ?? ""}
          autoFocus
          required
        />
      </label>
      <label className="field">
        <span>Password</span>
        <div className="pw-wrap">
          <input className="input" name="password" type={show ? "text" : "password"} autoComplete="current-password" required />
          <button type="button" className="pw-eye" onClick={() => setShow((s) => !s)} aria-label={show ? "Hide password" : "Show password"}>
            {show ? "Hide" : "Show"}
          </button>
        </div>
      </label>
      {state?.error && (
        <div className="alert" role="alert">
          {state.error}
        </div>
      )}
      <button className="btn" type="submit" disabled={pending}>
        {pending ? "Signing in…" : "Sign in"}
      </button>
    </form>
  );
}
