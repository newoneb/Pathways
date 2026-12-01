// Grants admin to an existing, verified user (sign in once at /login first).
//   npm run make-admin -- you@school.edu
import { eq } from "drizzle-orm";
import * as t from "../db/schema";
import { getDb } from "../lib/db";

async function main() {
  const email = process.argv[2]?.trim().toLowerCase();
  if (!email) throw new Error("usage: npm run make-admin -- <email>");
  const db = await getDb();
  const rows = await db.update(t.users).set({ isAdmin: true }).where(eq(t.users.email, email)).returning({ id: t.users.id, verifiedAt: t.users.verifiedAt });
  if (rows.length === 0) throw new Error(`No user with email ${email}. Sign in at /login first.`);
  console.log(`${email} is now an admin${rows[0].verifiedAt ? "" : " (verify the email before /admin will open)"}`);
}

main().then(
  () => process.exit(0),
  (err) => {
    console.error(err.message ?? err);
    process.exit(1);
  },
);
