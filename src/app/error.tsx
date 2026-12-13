"use client";

/** Shown when a page fails. Details go to the server log, not to the screen. */
export default function Error({ reset, error }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <main style={{ minHeight: "60dvh", display: "grid", placeItems: "center", padding: 20 }}>
      <div className="glass" style={{ padding: 32, maxWidth: 440, textAlign: "center" }}>
        <h1 style={{ marginTop: 0 }}>Something went wrong</h1>
        <p style={{ color: "var(--muted)" }}>
          Nothing you saved is lost. Try again; if it keeps happening, tell the admin{error.digest ? ` (error ${error.digest})` : ""}.
        </p>
        <div style={{ display: "flex", gap: 8, justifyContent: "center" }}>
          <button className="btn" onClick={reset}>Try again</button>
          <a className="btn ghost" href="/login">Home</a>
        </div>
      </div>
    </main>
  );
}
