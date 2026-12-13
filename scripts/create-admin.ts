/**
 * First-time setup: creates the default roles (if missing) and a super admin.
 *
 *   npm run create-admin
 *
 * Asks for name, mobile number and password in the terminal. The password is
 * never stored in plain text and never printed. Run it again to add another
 * super admin; it never deletes anything.
 */
import { createInterface } from "node:readline";
import { Writable } from "node:stream";
import bcrypt from "bcryptjs";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import * as schema from "../src/db/schema";
import { DEFAULT_ROLES } from "../src/lib/permissions";
import { normalizePhone } from "../src/lib/phone";

let muted = false;
const out = new Writable({
  write(chunk, _enc, cb) {
    if (!muted) process.stdout.write(chunk);
    cb();
  },
});
const rl = createInterface({ input: process.stdin, output: out, terminal: true });
// The question is printed by readline itself (printing it separately got wiped by the
// terminal's line redraw). For passwords, typing is hidden after the question is shown.
const ask = (q: string, hidden = false) =>
  new Promise<string>((resolve) => {
    muted = false;
    rl.question(q, (a) => {
      muted = false;
      if (hidden) process.stdout.write("\n");
      resolve(a.trim());
    });
    muted = hidden;
  });

async function main() {
  if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is not set (copy .env.example to .env)");
  const pool = new Pool({ connectionString: process.env.DATABASE_URL });
  const db = drizzle(pool, { schema });

  for (const r of DEFAULT_ROLES) {
    const exists = await db.query.roles.findFirst({ where: eq(schema.roles.name, r.name) });
    if (!exists) {
      await db.insert(schema.roles).values({ name: r.name, description: r.description, permissions: r.permissions, isSuperAdmin: !!r.isSuperAdmin });
      console.log(`  role created: ${r.name}`);
    }
  }
  const superRole = await db.query.roles.findFirst({ where: eq(schema.roles.isSuperAdmin, true) });
  if (!superRole) throw new Error("No super admin role found");

  console.log("\nCreate a super admin\n");
  const name = (process.env.ADMIN_NAME ?? (await ask("Full name: "))).trim();
  const phone = normalizePhone(process.env.ADMIN_PHONE ?? (await ask("Mobile number: ")));
  if (name.length < 2) throw new Error("Name is too short");
  if (!phone) throw new Error("Not a valid Sri Lankan mobile number");
  if (await db.query.users.findFirst({ where: eq(schema.users.phone, phone) })) throw new Error(`A user with ${phone} already exists`);

  let password = process.env.ADMIN_PASSWORD ?? "";
  if (!password) {
    password = await ask("Password (min 8 characters): ", true);
    const again = await ask("Password again: ", true);
    if (password !== again) throw new Error("Passwords do not match");
  }
  if (password.length < 8) throw new Error("Password must be at least 8 characters");

  await db.insert(schema.users).values({
    name,
    phone,
    roleId: superRole.id,
    passwordHash: await bcrypt.hash(password, 12),
    mustChangePassword: false,
  });
  console.log(`\n✓ Super admin ${name} (${phone}) created. Sign in at /login`);
  await pool.end();
}

main()
  .catch((e) => {
    console.error(`\n✗ ${e instanceof Error ? e.message : e}`);
    process.exitCode = 1;
  })
  .finally(() => rl.close());
