import type { NavSection } from "@/components/AppShell";
import { systemLink } from "./urls";
import type { SystemKey } from "./permissions";

/** Navigation for the two installable apps. Sections without a page yet show a "coming next" screen. */
export const APP_NAV: Record<"pos" | "classes", NavSection[]> = {
  pos: [
    { items: [{ href: "/", label: "Overview", icon: "★" }] },
    {
      title: "Counter",
      items: [
        { href: "/punch", label: "Punch in & out", icon: "⇄", permission: "pos.punch_out" },
        { href: "/on-rent", label: "On rent", icon: "⏱", permission: "pos.on_rent" },
        { href: "/customers", label: "Customers", icon: "👤", permission: "pos.customers" },
      ],
    },
    {
      title: "Stock",
      items: [
        { href: "/stock", label: "Stock hub", icon: "▤", permission: "pos.stock" },
        { href: "/loyalty", label: "Loyalty & discounts", icon: "♥", permission: "pos.loyalty" },
        { href: "/audit", label: "Audit trail", icon: "🧾", permission: "pos.audit" },
      ],
    },
  ],
  classes: [
    { items: [{ href: "/", label: "Overview", icon: "★" }] },
    {
      title: "Daily",
      items: [
        { href: "/portal", label: "Student portal", icon: "⌁", permission: "classes.portal" },
        { href: "/attendance", label: "Attendance", icon: "✓", permission: "classes.attendance" },
      ],
    },
    {
      title: "Manage",
      items: [
        { href: "/timetable", label: "Classes & time table", icon: "▦", permission: "classes.classes" },
        { href: "/people", label: "Students & teachers", icon: "👥", permission: "classes.people" },
        { href: "/salaries", label: "Salaries", icon: "Rs", permission: "classes.salaries" },
        { href: "/reports", label: "Reports", icon: "↗", permission: "classes.reports" },
        { href: "/settings", label: "SMS & settings", icon: "✉", permission: "classes.settings" },
      ],
    },
  ],
};

export const APP_META = {
  pos: { name: "Dayan Costume POS", short: "Costume POS" },
  classes: { name: "Dayan Dance Classes", short: "Classes" },
} as const;

/** <head> tags that make a system installable. React hoists them into <head>. */
export function InstallTags({ system }: { system: Extract<SystemKey, "pos" | "classes"> }) {
  return (
    <>
      <link rel="manifest" href={systemLink(system, "/app-manifest")} />
      <meta name="app-scope" content={systemLink(system, "/")} />
      <meta name="apple-mobile-web-app-capable" content="yes" />
      <meta name="apple-mobile-web-app-title" content={APP_META[system].short} />
    </>
  );
}

export function manifestFor(system: "pos" | "classes") {
  const scope = systemLink(system, "/");
  return {
    name: APP_META[system].name,
    short_name: APP_META[system].short,
    start_url: scope,
    scope,
    display: "standalone",
    background_color: "#f6f0fa",
    theme_color: "#7b3f8c",
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any maskable" },
    ],
  };
}
