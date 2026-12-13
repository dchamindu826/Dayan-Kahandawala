import { asc, eq, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireUser } from "@/lib/auth";
import { PageHead } from "@/components/AppShell";
import { ALL_PERMISSIONS, PERMISSIONS, SYSTEMS, type SystemKey } from "@/lib/permissions";
import { RoleSheet, DeleteRole } from "./RoleForms";

export const metadata = { title: "Roles & permissions" };

export default async function RolesPage() {
  await requireUser({ system: "admin", permission: "admin.users" });
  const roles = await db
    .select({
      id: schema.roles.id,
      name: schema.roles.name,
      description: schema.roles.description,
      permissions: schema.roles.permissions,
      isSuperAdmin: schema.roles.isSuperAdmin,
      users: sql<number>`count(${schema.users.id})::int`,
    })
    .from(schema.roles)
    .leftJoin(schema.users, eq(schema.users.roleId, schema.roles.id))
    .groupBy(schema.roles.id)
    .orderBy(asc(schema.roles.name));

  const groups = (Object.keys(PERMISSIONS) as SystemKey[]).map((s) => ({ key: s, label: SYSTEMS[s].label, perms: PERMISSIONS[s] }));

  return (
    <>
      <PageHead title="Roles & permissions" sub="A user sees only the systems and pages their role allows" actions={<RoleSheet groups={groups} />} />
      <div className="card glass" style={{ padding: 6, overflowX: "auto" }}>
        <table className="tbl">
          <thead>
            <tr>
              <th>Role</th>
              <th>Users</th>
              {groups.map((g) => (
                <th key={g.key}>{g.label}</th>
              ))}
              <th />
            </tr>
          </thead>
          <tbody>
            {roles.map((r) => {
              const perms = r.isSuperAdmin ? ALL_PERMISSIONS : r.permissions;
              return (
                <tr key={r.id}>
                  <td>
                    <strong>{r.name}</strong>
                    {r.description && <div style={{ fontSize: 12, color: "var(--muted)" }}>{r.description}</div>}
                  </td>
                  <td>{r.users}</td>
                  {groups.map((g) => {
                    const have = g.perms.filter((p) => perms.includes(p.key)).length;
                    return (
                      <td key={g.key}>
                        <span className={`chip${have ? "" : " off"}`}>{have === g.perms.length ? "Full" : have ? `${have}/${g.perms.length}` : "—"}</span>
                      </td>
                    );
                  })}
                  <td style={{ whiteSpace: "nowrap", textAlign: "right" }}>
                    {r.isSuperAdmin ? (
                      <span style={{ fontSize: 12, color: "var(--muted)" }}>Always everything</span>
                    ) : (
                      <>
                        <RoleSheet groups={groups} role={{ id: r.id, name: r.name, description: r.description ?? "", permissions: r.permissions }} />{" "}
                        {r.users === 0 && <DeleteRole id={r.id} name={r.name} />}
                      </>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </>
  );
}
