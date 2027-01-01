import { Suspense, type ReactNode } from "react";
import type { SessionUser } from "@/lib/auth";
import { SYSTEMS, type SystemKey } from "@/lib/permissions";
import { systemHome, systemLink } from "@/lib/urls";
import { logout } from "@/app/login/actions";
import ConnectionBadge from "./ConnectionBadge";
import Icon, { type IconName } from "./Icons";
export { Hero, Stat } from "./Blocks";
import SideNav, { type SideEntry, type SideLeaf } from "./SideNav";
import ThemeSwitch from "./ThemeSwitch";
import "./app-shell.css";

type Perm = string | string[];
export type NavLeaf = { href: string; label: string; permission?: Perm };
/** A numbered sidebar section. With subs it opens to show its pages, like the demos. */
export type NavEntry = NavLeaf & { icon?: IconName; subs?: NavLeaf[] };

const TAGLINE: Record<SystemKey, string> = {
  admin: "Admin panel · POS + Classes",
  pos: "Stock & rental system",
  classes: "Class & academy system",
};

const may = (user: SessionUser, p?: Perm) => !p || (Array.isArray(p) ? p : [p]).some((x) => user.permissions.includes(x));

/** Sidebar + content frame shared by Admin, POS and Classes. */
export default function AppShell({
  system,
  user,
  nav,
  topBar,
  offline = false,
  children,
}: {
  system: SystemKey;
  user: SessionUser;
  nav: NavEntry[];
  /** Shown under the logo, e.g. the branch picker and sync state of the offline apps */
  topBar?: ReactNode;
  offline?: boolean;
  children: ReactNode;
}) {
  const link = (l: NavLeaf): SideLeaf => ({ href: systemLink(system, l.href), label: l.label });
  const entries: SideEntry[] = [];
  for (const e of nav) {
    if (e.subs?.length) {
      // A section shows the pages this role may open; with none it is left out, with one it is a plain link
      const subs = e.subs.filter((s) => may(user, s.permission)).map(link);
      if (!subs.length) continue;
      entries.push({ href: subs[0].href, label: e.label, icon: e.icon, n: entries.length + 1, subs: subs.length > 1 ? subs : undefined });
    } else if (may(user, e.permission)) {
      entries.push({ ...link(e), icon: e.icon, n: entries.length + 1 });
    }
  }
  const others = user.systems.filter((s) => s !== system);
  const root = systemLink(system, "/");
  const OTHER_ICON: Record<SystemKey, IconName> = { admin: "scale", pos: "shirt", classes: "cap" };

  return (
    <div className={`shell sys-${system}`}>
      <aside className="side glass">
        <a href={root} className="brand">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/logo.png" alt="Dayan Kahandawala" />
          <span>{TAGLINE[system]}</span>
        </a>
        <Suspense fallback={<nav className="snav" />}>
          <SideNav root={root} overview={{ href: root, label: "Overview" }} entries={entries} />
        </Suspense>
        <div className="side-stage" aria-hidden>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/sidebar-dancer.jpg" alt="" width={460} height={478} />
        </div>
        <div className="side-foot">
          {offline && <ConnectionBadge />}
          <details className="me">
            <summary>
              <span className="avatar">{user.name.slice(0, 1).toUpperCase()}</span>
              <span className="who">
                <small>Working as</small>
                <strong>{user.name}</strong>
                <small>{user.roleName}</small>
              </span>
              <span className="gear" aria-label="Account and systems">
                <Icon name="gear" size={18} />
              </span>
            </summary>
            <div className="me-menu">
              <ThemeSwitch />
              {others.map((s) => (
                <a key={s} href={systemHome(s)}>
                  <Icon name={OTHER_ICON[s]} size={16} /> Open {SYSTEMS[s].label}
                </a>
              ))}
              <a href="/account/password">
                <Icon name="key" size={16} /> Change password
              </a>
              <form action={logout}>
                <button type="submit">
                  <Icon name="logout" size={16} /> Sign out
                </button>
              </form>
            </div>
          </details>
          {others.length > 0 && (
            <div className="side-switch">
              {others.map((s) => (
                <a key={s} href={systemHome(s)}>
                  → {SYSTEMS[s].label}
                </a>
              ))}
            </div>
          )}
        </div>
      </aside>
      <main className="content">
        {topBar && <div className="topbar no-print">{topBar}</div>}
        {children}
      </main>
    </div>
  );
}

export function PageHead({ title, sub, actions }: { title: string; sub?: ReactNode; actions?: ReactNode }) {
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

export function Tile({ label, value, hint, hi }: { label: string; value: ReactNode; hint?: ReactNode; hi?: boolean }) {
  return (
    <div className={`tile glass${hi ? " hi" : ""}`}>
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
