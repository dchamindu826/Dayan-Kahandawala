import { asc } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireUser } from "@/lib/auth";
import { PageHead, Empty } from "@/components/AppShell";
import { formatPhone } from "@/lib/phone";
import { UserSheet, ResetSheet } from "./UserForms";

export const metadata = { title: "Users" };

export default async function UsersPage() {
  const me = await requireUser({ system: "admin", permission: "admin.users" });
  const [users, roles, branches] = await Promise.all([
    db.query.users.findMany({ with: { role: true, branches: { with: { branch: true } } }, orderBy: asc(schema.users.name) }),
    db.query.roles.findMany({ orderBy: asc(schema.roles.name) }),
    db.query.branches.findMany({ orderBy: asc(schema.branches.name) }),
  ]);
  const roleOpts = roles.filter((r) => me.isSuperAdmin || !r.isSuperAdmin).map((r) => ({ id: r.id, name: r.name }));
  const branchOpts = branches.map((b) => ({ id: b.id, name: b.name }));

  return (
    <>
      <PageHead
        title="Users"
        sub="Everyone signs in with their mobile number"
        actions={<UserSheet roles={roleOpts} branches={branchOpts} />}
      />
      {users.length === 0 ? (
        <Empty title="No users yet" />
      ) : (
        <div className="card glass" style={{ padding: 6, overflowX: "auto" }}>
          <table className="tbl">
            <thead>
              <tr>
                <th>Name</th>
                <th>Mobile</th>
                <th>Role</th>
                <th>Branches</th>
                <th>Last sign in</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {users.map((u) => {
                const locked = u.role.isSuperAdmin && !me.isSuperAdmin;
                return (
                  <tr key={u.id} style={{ opacity: u.active ? 1 : 0.55 }}>
                    <td>
                      <strong>{u.name}</strong> {!u.active && <span className="chip off">Disabled</span>}
                      {u.mustChangePassword && u.active && <span className="chip off" style={{ marginLeft: 4 }}>Temp password</span>}
                    </td>
                    <td>{formatPhone(u.phone)}</td>
                    <td><span className="chip">{u.role.name}</span></td>
                    <td style={{ color: "var(--muted)" }}>{u.branches.map((b) => b.branch.name).join(", ") || "All / none"}</td>
                    <td style={{ color: "var(--muted)" }}>{u.lastLoginAt ? u.lastLoginAt.toLocaleString("en-GB", { timeZone: "Asia/Colombo" }) : "Never"}</td>
                    <td style={{ whiteSpace: "nowrap", textAlign: "right" }}>
                      {!locked && (
                        <>
                          <UserSheet
                            roles={roleOpts}
                            branches={branchOpts}
                            user={{ id: u.id, name: u.name, phone: u.phone, roleId: u.roleId, active: u.active, branchIds: u.branches.map((b) => b.branchId) }}
                          />{" "}
                          <ResetSheet id={u.id} name={u.name} />
                        </>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
