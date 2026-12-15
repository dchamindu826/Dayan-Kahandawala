"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import Icon, { type IconName } from "./Icons";

export type SideLeaf = { href: string; label: string };
export type SideEntry = SideLeaf & { n: number; icon?: IconName; subs?: SideLeaf[] };

/** How well a link matches the current address: -1 = not at all, higher = more specific. */
function score(href: string, path: string, sp: URLSearchParams, root: string): number {
  const [hp, q = ""] = href.split("?");
  const clean = path.replace(/\/$/, "") || "/";
  const target = hp.replace(/\/$/, "") || "/";
  const pathOk = target === root.replace(/\/$/, "") ? clean === target : clean === target || clean.startsWith(`${target}/`);
  if (!pathOk) return -1;
  const want = new URLSearchParams(q);
  for (const [k, v] of want) if (sp.get(k) !== v) return -1;
  return target.length + 1000 * [...want.keys()].length;
}

/** Sidebar: Overview, then numbered sections; a section with sub-pages opens like the demos. */
export default function SideNav({ root, overview, entries }: { root: string; overview: SideLeaf; entries: SideEntry[] }) {
  const path = usePathname();
  const sp = useSearchParams();
  const params = new URLSearchParams(sp.toString());

  const activeSub = (e: SideEntry) => {
    let best: string | null = null;
    let top = -1;
    for (const s of e.subs ?? []) {
      const v = score(s.href, path, params, root);
      if (v > top) [top, best] = [v, s.href];
    }
    return best;
  };
  const isCur = (e: SideEntry) => (e.subs?.length ? activeSub(e) !== null || score(e.href, path, params, root) >= 0 : score(e.href, path, params, root) >= 0);
  const current = entries.find(isCur)?.href ?? null;
  const [open, setOpen] = useState<string | null>(current);
  useEffect(() => setOpen(current), [current]);
  const onOverview = score(overview.href, path, params, root) >= 0;

  return (
    <nav className="snav" aria-label="Main">
      <Link href={overview.href} className={`ovbtn${onOverview ? " on" : ""}`} aria-current={onOverview ? "page" : undefined}>
        <i><Icon name="grid" size={18} /></i>
        <span>{overview.label}</span>
      </Link>
      {entries.map((e) => {
        const cur = isCur(e);
        const subs = e.subs ?? [];
        if (!subs.length) {
          return (
            <div key={e.href} className={`sec solo${cur ? " cur" : ""}`}>
              <Link href={e.href} className="sh" aria-current={cur ? "page" : undefined}>
                <i><Icon name={e.icon ?? "star"} size={18} /></i>
                <span>{e.label}</span>
              </Link>
            </div>
          );
        }
        const isOpen = open === e.href;
        const on = activeSub(e);
        return (
          <div key={e.href} className={`sec${isOpen ? " open" : ""}${cur ? " cur" : ""}`}>
            <button type="button" className="sh" aria-expanded={isOpen} onClick={() => setOpen(isOpen ? null : e.href)}>
              <i><Icon name={e.icon ?? "star"} size={18} /></i>
              <span>{e.label}</span>
              <b className="chev" aria-hidden>›</b>
            </button>
            <div className="secsub">
              <div>
                {subs.map((s) => (
                  <Link key={s.href} href={s.href} className={on === s.href ? "on" : ""} aria-current={on === s.href ? "page" : undefined} tabIndex={isOpen ? 0 : -1}>
                    {s.label}
                  </Link>
                ))}
              </div>
            </div>
          </div>
        );
      })}
    </nav>
  );
}
