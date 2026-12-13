import AppShell, { type NavSection } from "@/components/AppShell";
import { requireUser } from "@/lib/auth";

const NAV: NavSection[] = [
  { items: [{ href: "/", label: "Overview", icon: "★" }] },
  {
    title: "Money",
    items: [
      { href: "/income", label: "Income", icon: "↓", permission: "admin.income" },
      { href: "/expenses", label: "Expenses", icon: "↑", permission: "admin.expenses" },
      { href: "/reports", label: "Reports", icon: "▤", permission: "admin.reports" },
    ],
  },
  {
    title: "People",
    items: [
      { href: "/users", label: "Users", icon: "👤", permission: "admin.users" },
      { href: "/roles", label: "Roles & permissions", icon: "🔑", permission: "admin.users" },
      { href: "/branches", label: "Branches", icon: "🏛", permission: "admin.branches" },
    ],
  },
  {
    title: "Records",
    items: [{ href: "/audit", label: "Audit trail", icon: "🧾", permission: "admin.audit" }],
  },
];

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const user = await requireUser({ system: "admin" });
  return (
    <AppShell system="admin" user={user} sections={NAV}>
      {children}
    </AppShell>
  );
}
