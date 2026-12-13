import Link from "next/link";

export default function Forbidden() {
  return (
    <main style={{ minHeight: "100dvh", display: "grid", placeItems: "center", padding: 20 }}>
      <div className="glass" style={{ padding: 32, maxWidth: 420, textAlign: "center" }}>
        <h1 style={{ marginTop: 0 }}>No access</h1>
        <p style={{ color: "var(--muted)" }}>Your role does not include this page. Ask an admin if you need it.</p>
        <Link className="btn" href="/login">Back</Link>
      </div>
    </main>
  );
}
