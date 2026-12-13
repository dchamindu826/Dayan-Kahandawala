import type { ReactNode } from "react";
import type { SessionUser } from "@/lib/auth";
import { SYSTEMS, type SystemKey } from "@/lib/permissions";
import { systemHome, systemLink } from "@/lib/urls";
import { logout } from "@/app/login/actions";
import NavLinks, { type NavItem } from "./NavLinks";
import ConnectionBadge from "./ConnectionBadge";
import "./app-shell.css";

export type NavSection = { title?: string; items: (NavItem & { permission?: string })[] };

/** Sidebar + content frame shared by Admin, POS and Classes. */
export default function AppShell({
  system,
  user,
  sections,
  offline = false,
  children,
}: {
  system: SystemKey;
  user: SessionUser;
  sections: NavSection[];
  offline?: boolean;
  children: ReactNode;
}) {
  const visible = sections
    .map((s) => ({
      ...s,
      items: s.items
        .filter((i) => !i.permission || user.permissions.includes(i.permission))
        .map(({ permission: _p, ...i }) => ({ ...i, href: systemLink(system, i.href) })),
    }))
    .filter((s) => s.items.length);
  const others = user.systems.filter((s) => s !== system);

  return (
    <div className="shell">
      <aside className="side glass">
        <a href={systemLink(system, "/")} className="side-logo">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/logo.png" alt="Dayan Kahandawala" />
          <span>{SYSTEMS[system].label}</span>
        </a>
        <nav className="side-nav">
          {visible.map((s, i) => (
            <div key={i} className="side-sec">
              {s.title && <div className="side-title">{s.title}</div>}
              <NavLinks items={s.items} root={systemLink(system, "/")} />
            </div>
          ))}
        </nav>
        <div className="side-foot">
          {offline && <ConnectionBadge />}
          {others.length > 0 && (
            <div className="side-switch">
              {others.map((s: SystemKey) => (
                <a key={s} href={systemHome(s)} className="chip">
                  → {SYSTEMS[s].label}
                </a>
              ))}
            </div>
          )}
          <div className="side-user">
            <div className="avatar">{user.name.slice(0, 1).toUpperCase()}</div>
            <div className="who">
              <strong>{user.name}</strong>
              <small>{user.roleName}</small>
            </div>
          </div>
          <div className="side-actions">
            <a className="btn ghost sm" href="/account/password">Password</a>
            <form action={logout}>
              <button className="btn ghost sm">Sign out</button>
            </form>
          </div>
        </div>
      </aside>
      <main className="content">{children}</main>
    </div>
  );
}

export function PageHead({ title, sub, actions }: { title: string; sub?: string; actions?: ReactNode }) {
  return (
    <header className="page-head">
      <div>
        <h1>{title}</h1>
        {sub && <p>{sub}</p>}
      </div>
      {actions && <div className="page-actions">{actions}</div>}
    </header>
  );
}

export function Tile({ label, value, hint }: { label: string; value: ReactNode; hint?: string }) {
  return (
    <div className="tile glass">
      <span>{label}</span>
      <strong>{value}</strong>
      {hint && <small>{hint}</small>}
    </div>
  );
}

export function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="empty glass">
      <strong>{title}</strong>
      {children && <p>{children}</p>}
    </div>
  );
}
