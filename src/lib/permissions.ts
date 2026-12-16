/**
 * Every permission in the platform. A role is a list of these keys.
 * The part before the dot is the system the permission belongs to.
 */
export const SYSTEMS = {
  admin: { label: "Admin panel", subdomain: "admin", path: "/admin" },
  pos: { label: "Costume POS", subdomain: "pos", path: "/pos" },
  classes: { label: "Class dashboard", subdomain: "class", path: "/classes" },
} as const;

export type SystemKey = keyof typeof SYSTEMS;

export const PERMISSIONS: Record<SystemKey, { key: string; label: string }[]> = {
  admin: [
    { key: "admin.users", label: "Users & roles" },
    { key: "admin.branches", label: "Branches" },
    { key: "admin.income", label: "Income" },
    { key: "admin.expenses", label: "Expenses" },
    { key: "admin.reports", label: "Reports" },
    { key: "admin.audit", label: "Audit trail" },
  ],
  pos: [
    { key: "pos.stock", label: "Stock & stock in" },
    { key: "pos.punch_out", label: "Punch out (issue)" },
    { key: "pos.punch_in", label: "Punch in (return)" },
    { key: "pos.sell", label: "Sell items" },
    { key: "pos.orders", label: "Made-to-order work" },
    { key: "pos.on_rent", label: "On rent" },
    { key: "pos.customers", label: "Customers" },
    { key: "pos.loyalty", label: "Loyalty & discounts" },
    { key: "pos.audit", label: "POS audit trail" },
  ],
  classes: [
    { key: "classes.classes", label: "Classes & time table" },
    { key: "classes.people", label: "Students & teachers" },
    { key: "classes.attendance", label: "Attendance" },
    { key: "classes.portal", label: "Student portal (fees & scan)" },
    { key: "classes.salaries", label: "Salaries" },
    { key: "classes.reports", label: "Class reports" },
    { key: "classes.settings", label: "SMS & class settings" },
  ],
};

export const ALL_PERMISSIONS = Object.values(PERMISSIONS).flatMap((list) => list.map((p) => p.key));

export function systemOf(permission: string): SystemKey | null {
  const s = permission.split(".")[0];
  return s in SYSTEMS ? (s as SystemKey) : null;
}

export function systemsFor(perms: string[]): SystemKey[] {
  const set = new Set(perms.map(systemOf).filter(Boolean) as SystemKey[]);
  return (Object.keys(SYSTEMS) as SystemKey[]).filter((s) => set.has(s));
}

/** Roles created on first setup. They can be edited later in the Admin panel. */
export const DEFAULT_ROLES: { name: string; description: string; permissions: string[]; isSuperAdmin?: boolean }[] = [
  { name: "Super admin", description: "Everything, every branch", permissions: ALL_PERMISSIONS, isSuperAdmin: true },
  {
    name: "Branch manager",
    description: "Runs a branch: POS, classes, income and expenses",
    permissions: ALL_PERMISSIONS.filter((p) => p !== "admin.users" && p !== "pos.loyalty"),
  },
  {
    name: "Front desk — POS",
    description: "Costume issue and return",
    permissions: ["pos.punch_out", "pos.punch_in", "pos.sell", "pos.orders", "pos.on_rent", "pos.customers"],
  },
  {
    name: "Front desk — Classes",
    description: "Scan class cards and take fees",
    permissions: ["classes.portal", "classes.attendance", "classes.people"],
  },
  { name: "Teacher", description: "Own classes and attendance", permissions: ["classes.classes", "classes.attendance"] },
  {
    name: "Accountant",
    description: "Money in and out, reports",
    permissions: ["admin.income", "admin.expenses", "admin.reports", "classes.salaries", "classes.reports"],
  },
];
