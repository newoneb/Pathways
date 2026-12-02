// Runs before `npm run dev`: on a fresh local database, loads the taxonomy, a few dev schools and
// 300 synthetic profiles, then recomputes, so every page has something to show. Fast no-op after.
import { sql } from "drizzle-orm";
import { getDb, rowsOf } from "../lib/db";
import { recompute } from "../lib/recompute";
import { seedCuratedFirms, seedWorldUniversities } from "../lib/refdata";
import { seedDevSchools, seedTaxonomy } from "../lib/seed";
import { seedSynthetic } from "../lib/synthetic";

async function main() {
  if (process.env.DATABASE_URL) return; // a real database is never auto-seeded
  const db = await getDb();
  const [{ n }] = rowsOf<{ n: number }>(await db.execute(sql`select count(*)::int as n from orgs`));
  if (n > 0) return;
  console.log("First run: setting up a local database with sample data (a few seconds)…");
  await seedTaxonomy(db);
  await seedCuratedFirms(db);
  await seedDevSchools(db);
  await seedWorldUniversities(db);
  await seedSynthetic(db);
  await recompute(db, { includeSynthetic: true });
  console.log("Local database ready (.data/pglite). Sample profiles are synthetic and never shown in production.");
}

main().then(
  () => process.exit(0),
  (err) => {
    console.error(err);
    process.exit(1);
  },
);
