"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

export type NavItem = { href: string; label: string; icon?: string };

export default function NavLinks({ items, root }: { items: NavItem[]; root: string }) {
  const path = usePathname();
  return (
    <>
      {items.map((i) => {
        const active = i.href === root ? path === root || path === `${root}/` : path === i.href || path.startsWith(`${i.href}/`);
        return (
          <Link key={i.href} href={i.href} className={`side-link${active ? " on" : ""}`}>
            <span className="ico">{i.icon ?? "•"}</span>
            {i.label}
          </Link>
        );
      })}
    </>
  );
}
