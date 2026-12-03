// Fresh database for end-to-end tests: migrations, taxonomy, dev schools, 300 synthetic profiles,
// recompute. Run by playwright.config.ts before the server starts.
//  - Default: a PGlite folder (EXITS_DATA_DIR, must contain "e2e").
//  - With DATABASE_URL (npm run e2e:pg): a real Postgres database whose name contains "e2e" or
//    "test". Its schema is dropped and rebuilt, exercising the production driver and migrator.
import { rmSync } from "node:fs";
import { eq } from "drizzle-orm";
import * as t from "../db/schema";
import { currentCycle } from "../lib/board";
import { getDb } from "../lib/db";
import { recompute } from "../lib/recompute";
import { seedCuratedFirms, seedWorldUniversities } from "../lib/refdata";
import { seedDevSchools, seedTaxonomy } from "../lib/seed";
import { seedSynthetic } from "../lib/synthetic";

async function resetPostgres(url: string) {
  const name = new URL(url).pathname.slice(1);
  if (!/e2e|test/i.test(name)) throw new Error(`Refusing to reset database "${name}": its name must contain e2e or test`);
  const { Pool } = await import("pg");
  const { drizzle } = await import("drizzle-orm/node-postgres");
  const { migrate } = await import("drizzle-orm/node-postgres/migrator");
  const pool = new Pool({ connectionString: url });
  await pool.query("drop schema if exists drizzle cascade; drop schema public cascade; create schema public;");
  await migrate(drizzle(pool), { migrationsFolder: "db/migrations" });
  await pool.end();
}

async function main() {
  const url = process.env.DATABASE_URL;
  if (url) await resetPostgres(url);
  else {
    const dir = process.env.EXITS_DATA_DIR;
    if (!dir || !dir.includes("e2e")) throw new Error("EXITS_DATA_DIR must point at an e2e directory");
    rmSync(dir, { recursive: true, force: true });
  }
  const db = await getDb();
  await seedTaxonomy(db);
  await seedCuratedFirms(db);
  await seedDevSchools(db);
  await seedWorldUniversities(db);
  await seedSynthetic(db);
  // One open posting for the live board test (D-056), closing in ten days.
  const [evercore] = await db.select({ id: t.orgs.id }).from(t.orgs).where(eq(t.orgs.slug, "evercore"));
  const deadline = new Date(Date.now() + 10 * 86_400_000).toISOString().slice(0, 10);
  if (evercore) await db.insert(t.postings).values({ orgId: evercore.id, cycleYear: currentCycle(), title: "Summer Analyst Program (test)", status: "open", deadline, url: "https://example.com/apply" });
  console.log("e2e data ready:", await recompute(db, { includeSynthetic: true }));
}

main().then(
  () => process.exit(0),
  (err) => {
    console.error(err);
    process.exit(1);
  },
);
