import type { NavEntry } from "@/components/AppShell";
import { systemLink } from "./urls";
import type { SystemKey } from "./permissions";

/** Sidebar sections of each system, numbered in this order (Overview is always first). */
export const APP_NAV: Record<SystemKey, NavEntry[]> = {
  admin: [
    {
      href: "/users",
      label: "Users & Roles", icon: "key",
      subs: [
        { href: "/users", label: "Users", permission: "admin.users" },
        { href: "/roles", label: "Roles & permissions", permission: "admin.users" },
      ],
    },
    { href: "/branches", label: "Branches", icon: "building", permission: "admin.branches" },
    { href: "/income", label: "Income", icon: "up", permission: "admin.income" },
    { href: "/expenses", label: "Expenses", icon: "down", permission: "admin.expenses" },
    { href: "/reports", label: "Reports", permission: "admin.reports", icon: "chart" },
    { href: "/audit", label: "Audit trail", permission: "admin.audit", icon: "receipt" },
  ],
  pos: [
    {
      href: "/stock",
      label: "Stock manage hub", icon: "box",
      subs: [
        { href: "/stock", label: "Costumes & jewellery", permission: "pos.stock" },
        { href: "/stock/in", label: "Stock in", permission: "pos.stock" },
        { href: "/stock/items", label: "All pieces", permission: "pos.stock" },
        { href: "/stock/products", label: "Sale products", permission: "pos.stock" },
        { href: "/stock/blank-labels", label: "Blank QR labels", permission: "pos.stock" },
      ],
    },
    {
      href: "/punch",
      label: "Punch in & Out", icon: "swap",
      subs: [
        { href: "/punch", label: "Punch out (issue)", permission: "pos.punch_out" },
        { href: "/punch?tab=in", label: "Punch in (return)", permission: "pos.punch_in" },
      ],
    },
    {
      href: "/sell",
      label: "Sell", icon: "tag",
      subs: [
        { href: "/sell", label: "New sale", permission: "pos.sell" },
        { href: "/sales", label: "Sales history", permission: "pos.sell" },
      ],
    },
    { href: "/orders", label: "Made to order", icon: "scissors", permission: "pos.orders" },
    { href: "/on-rent", label: "On rent", icon: "clock", permission: "pos.on_rent" },
    { href: "/customers", label: "Customers", icon: "users", permission: "pos.customers" },
    { href: "/loyalty", label: "Loyalty", icon: "star", permission: "pos.loyalty" },
    { href: "/audit", label: "Audit trail", permission: "pos.audit", icon: "receipt" },
  ],
  classes: [
    {
      href: "/timetable",
      label: "Classes & Time Table", icon: "calendar",
      subs: [
        { href: "/timetable", label: "Time table", permission: "classes.classes" },
        { href: "/cards", label: "Class cards", permission: "classes.people" },
        { href: "/cards/qr", label: "Student QR sheets", permission: "classes.people" },
      ],
    },
    {
      href: "/people",
      label: "Students & Teachers", icon: "cap",
      subs: [
        { href: "/people", label: "Students", permission: "classes.people" },
        { href: "/people?tab=teachers", label: "Teachers", permission: "classes.people" },
        { href: "/registrations", label: "Registrations", permission: "classes.people" },
        { href: "/enquiries", label: "Website enquiries", permission: "classes.people" },
      ],
    },
    {
      href: "/attendance",
      label: "Attendance", icon: "check",
      subs: [
        { href: "/attendance", label: "Class wise", permission: "classes.attendance" },
        { href: "/attendance?tab=student", label: "Student wise", permission: "classes.attendance" },
      ],
    },
    { href: "/reports", label: "Reports", permission: "classes.reports", icon: "chart" },
    { href: "/salaries", label: "Salaries", icon: "cash", permission: "classes.salaries" },
    { href: "/portal", label: "Student Portal", icon: "qr", permission: "classes.portal" },
    { href: "/settings", label: "Branches & SMS", icon: "gear", permission: "classes.settings" },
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
