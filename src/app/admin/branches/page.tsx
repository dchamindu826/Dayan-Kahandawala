import { asc, eq, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireUser } from "@/lib/auth";
import { Empty, PageHead } from "@/components/AppShell";
import { BranchSheet } from "./BranchForm";

export const metadata = { title: "Branches" };

export default async function BranchesPage() {
  await requireUser({ system: "admin", permission: "admin.branches" });
  const branches = await db
    .select({
      id: schema.branches.id,
      name: schema.branches.name,
      address: schema.branches.address,
      phone: schema.branches.phone,
      hasPos: schema.branches.hasPos,
      hasClasses: schema.branches.hasClasses,
      staff: sql<number>`count(${schema.userBranches.userId})::int`,
    })
    .from(schema.branches)
    .leftJoin(schema.userBranches, eq(schema.userBranches.branchId, schema.branches.id))
    .groupBy(schema.branches.id)
    .orderBy(asc(schema.branches.name));

  return (
    <>
      <PageHead title="Branches" sub="Where classes run and costumes are rented" actions={<BranchSheet />} />
      {branches.length === 0 ? (
        <Empty title="No branches yet">Add the main studio first.</Empty>
      ) : (
        <div className="tiles">
          {branches.map((b) => (
            <div key={b.id} className="tile glass" style={{ gap: 8 }}>
              <strong style={{ fontSize: 19 }}>{b.name}</strong>
              <small>{b.address || "No address"}</small>
              <small>{b.phone || "No phone"}</small>
              <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                <span className={`chip${b.hasPos ? "" : " off"}`}>Costume POS</span>
                <span className={`chip${b.hasClasses ? "" : " off"}`}>Classes</span>
                <span className="chip off">{b.staff} staff</span>
              </div>
              <div>
                <BranchSheet branch={{ ...b, address: b.address ?? "", phone: b.phone ?? "" }} />
              </div>
            </div>
          ))}
        </div>
      )}
    </>
  );
}
