import Link from "next/link";

export default function NotFound() {
  return (
    <main style={{ minHeight: "60dvh", display: "grid", placeItems: "center", padding: 20 }}>
      <div className="glass" style={{ padding: 32, maxWidth: 420, textAlign: "center" }}>
        <h1 style={{ marginTop: 0 }}>Page not found</h1>
        <p style={{ color: "var(--muted)" }}>This page does not exist, or it was moved.</p>
        <Link className="btn" href="/login">Go home</Link>
      </div>
    </main>
  );
}
