import type { NavEntry } from "@/components/AppShell";
import { systemLink } from "./urls";
import type { SystemKey } from "./permissions";

/** Sidebar sections of each system, numbered in this order (Overview is always first). */
export const APP_NAV: Record<SystemKey, NavEntry[]> = {
  admin: [
    {
      href: "/users",
      label: "Users & Roles",
      subs: [
        { href: "/users", label: "Users", permission: "admin.users" },
        { href: "/roles", label: "Roles & permissions", permission: "admin.users" },
      ],
    },
    { href: "/branches", label: "Branches", permission: "admin.branches" },
    { href: "/income", label: "Income", permission: "admin.income" },
    { href: "/expenses", label: "Expenses", permission: "admin.expenses" },
    { href: "/reports", label: "Reports", permission: "admin.reports" },
    { href: "/audit", label: "Audit trail", permission: "admin.audit" },
  ],
  pos: [
    {
      href: "/stock",
      label: "Stock manage hub",
      subs: [
        { href: "/stock", label: "Costumes & jewellery", permission: "pos.stock" },
        { href: "/stock/in", label: "Stock in", permission: "pos.stock" },
        { href: "/stock/items", label: "All pieces", permission: "pos.stock" },
      ],
    },
    {
      href: "/punch",
      label: "Punch in & Out",
      subs: [
        { href: "/punch", label: "Punch out (issue)", permission: "pos.punch_out" },
        { href: "/punch?tab=in", label: "Punch in (return)", permission: "pos.punch_in" },
      ],
    },
    { href: "/on-rent", label: "On rent", permission: "pos.on_rent" },
    { href: "/customers", label: "Customers", permission: "pos.customers" },
    { href: "/loyalty", label: "Loyalty", permission: "pos.loyalty" },
    { href: "/audit", label: "Audit trail", permission: "pos.audit" },
  ],
  classes: [
    {
      href: "/timetable",
      label: "Classes & Time Table",
      subs: [
        { href: "/timetable", label: "Time table", permission: "classes.classes" },
        { href: "/cards", label: "Class cards", permission: "classes.people" },
      ],
    },
    {
      href: "/people",
      label: "Students & Teachers",
      subs: [
        { href: "/people", label: "Students", permission: "classes.people" },
        { href: "/people?tab=teachers", label: "Teachers", permission: "classes.people" },
      ],
    },
    {
      href: "/attendance",
      label: "Attendance",
      subs: [
        { href: "/attendance", label: "Class wise", permission: "classes.attendance" },
        { href: "/attendance?tab=student", label: "Student wise", permission: "classes.attendance" },
      ],
    },
    { href: "/reports", label: "Reports", permission: "classes.reports" },
    { href: "/salaries", label: "Salaries", permission: "classes.salaries" },
    { href: "/portal", label: "Student Portal", permission: "classes.portal" },
    { href: "/settings", label: "Branches & SMS", permission: "classes.settings" },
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
