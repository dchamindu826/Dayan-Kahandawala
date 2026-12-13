"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";

export default function BranchPicker({ branches, value }: { branches: { id: string; name: string }[]; value: string | null }) {
  const router = useRouter();
  const path = usePathname();
  const sp = useSearchParams();
  if (branches.length < 2) return null;
  return (
    <select
      className="input"
      style={{ height: 40, width: "auto", minWidth: 180 }}
      value={value ?? ""}
      aria-label="Branch"
      onChange={(e) => {
        const q = new URLSearchParams(sp.toString());
        if (e.target.value) q.set("branch", e.target.value);
        else q.delete("branch");
        router.push(`${path}?${q}`);
      }}
    >
      <option value="">All branches</option>
      {branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
    </select>
  );
}
