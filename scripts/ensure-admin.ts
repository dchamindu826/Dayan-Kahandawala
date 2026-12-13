/**
 * For hosts without a terminal (e.g. Render free): on start, if the database has NO users
 * and FIRST_ADMIN_NAME / FIRST_ADMIN_PHONE / FIRST_ADMIN_PASSWORD are set, create the default
 * roles and that super admin. The password must be changed at first sign-in.
 * Does nothing once any user exists — remove the three settings after the first sign-in.
 */
import bcrypt from "bcryptjs";
import { eq, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import * as schema from "../src/db/schema";
import { DEFAULT_ROLES } from "../src/lib/permissions";
import { normalizePhone } from "../src/lib/phone";

async function main() {
  const { FIRST_ADMIN_NAME: name, FIRST_ADMIN_PHONE: rawPhone, FIRST_ADMIN_PASSWORD: password } = process.env;
  const pool = new Pool({ connectionString: process.env.DATABASE_URL });
  const db = drizzle(pool, { schema });
  try {
    const [{ n }] = await db.select({ n: sql<number>`count(*)::int` }).from(schema.users);
    if (n > 0) return;
    if (!name || !rawPhone || !password) {
      console.log("No users yet. Set FIRST_ADMIN_NAME, FIRST_ADMIN_PHONE and FIRST_ADMIN_PASSWORD to create the first admin.");
      return;
    }
    const phone = normalizePhone(rawPhone);
    if (!phone || name.trim().length < 2 || password.length < 8) {
      console.log("FIRST_ADMIN_* settings are not valid (mobile 07XXXXXXXX, password 8+ characters). Skipping.");
      return;
    }
    for (const r of DEFAULT_ROLES) {
      if (!(await db.query.roles.findFirst({ where: eq(schema.roles.name, r.name) }))) {
        await db.insert(schema.roles).values({ name: r.name, description: r.description, permissions: r.permissions, isSuperAdmin: !!r.isSuperAdmin });
      }
    }
    const role = await db.query.roles.findFirst({ where: eq(schema.roles.isSuperAdmin, true) });
    await db.insert(schema.users).values({ name: name.trim(), phone, roleId: role!.id, passwordHash: await bcrypt.hash(password, 12), mustChangePassword: true });
    console.log(`Created first super admin ${name.trim()} (${phone}). Remove the FIRST_ADMIN_* settings now.`);
  } finally {
    await pool.end();
  }
}

main().catch((e) => {
  // Never stop the app from starting because of this step
  console.error("ensure-admin:", e instanceof Error ? e.message : e);
});
