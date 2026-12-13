import Link from "next/link";

/** Prev / next links that keep the current filters. */
export default function Pager({ base, sp, page, hasMore }: { base: string; sp: Record<string, string | undefined>; page: number; hasMore: boolean }) {
  if (page === 1 && !hasMore) return null;
  const href = (p: number) => {
    const q = new URLSearchParams(Object.entries(sp).filter(([, v]) => v) as [string, string][]);
    q.set("page", String(p));
    return `${base}?${q}`;
  };
  return (
    <div style={{ display: "flex", gap: 8, justifyContent: "flex-end", marginTop: 12 }}>
      {page > 1 && <Link className="btn ghost sm" href={href(page - 1)}>← Newer</Link>}
      {hasMore && <Link className="btn ghost sm" href={href(page + 1)}>Older →</Link>}
    </div>
  );
}
