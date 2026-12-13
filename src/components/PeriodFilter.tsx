"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";

const PERIODS: [string, string][] = [
  ["today", "Today"],
  ["yesterday", "Yesterday"],
  ["week", "7 days"],
  ["month", "This month"],
  ["last_month", "Last month"],
  ["three_months", "3 months"],
  ["year", "This year"],
  ["custom", "Custom"],
];

/** One row of filters above the figures: period chips, custom dates, branch. */
export default function PeriodFilter({
  period,
  from,
  to,
  branches,
  branch,
}: {
  period: string;
  from: string;
  to: string;
  branches: { id: string; name: string }[];
  branch: string | null;
}) {
  const router = useRouter();
  const path = usePathname();
  const sp = useSearchParams();
  const [f, setF] = useState(from);
  const [t, setT] = useState(to);

  const go = (changes: Record<string, string | null>) => {
    const q = new URLSearchParams(sp.toString());
    for (const [k, v] of Object.entries(changes)) (v ? q.set(k, v) : q.delete(k));
    if (q.get("period") !== "custom") {
      q.delete("from");
      q.delete("to");
    }
    q.delete("page");
    router.push(`${path}?${q.toString()}`);
  };

  return (
    <div className="filters glass">
      <div className="seg" role="tablist" aria-label="Period">
        {PERIODS.map(([k, label]) => (
          <button
            key={k}
            type="button"
            role="tab"
            aria-selected={period === k}
            className={period === k ? "on" : ""}
            onClick={() => (k === "custom" ? go({ period: "custom", from: f, to: t }) : go({ period: k }))}
          >
            {label}
          </button>
        ))}
      </div>
      {period === "custom" && (
        <div className="dates">
          <input className="input" type="date" value={f} max={t} onChange={(e) => setF(e.target.value)} aria-label="From" />
          <span>to</span>
          <input className="input" type="date" value={t} min={f} onChange={(e) => setT(e.target.value)} aria-label="To" />
          <button type="button" className="btn sm" onClick={() => go({ period: "custom", from: f, to: t })}>
            Apply
          </button>
        </div>
      )}
      {branches.length > 1 && (
        <select className="input branch" value={branch ?? ""} onChange={(e) => go({ branch: e.target.value || null })} aria-label="Branch">
          <option value="">All branches</option>
          {branches.map((b) => (
            <option key={b.id} value={b.id}>
              {b.name}
            </option>
          ))}
        </select>
      )}
    </div>
  );
}
