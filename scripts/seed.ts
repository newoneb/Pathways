// Seeds the curated taxonomy (orgs, groups, roles, tracks, cities), the curated firm supplement and
// the world universities list. Idempotent; unchanged data is skipped.
//   npm run db:seed                    taxonomy, firms, universities (production)
//   npm run db:seed -- --dev-schools   + a small fixture list of schools (no OPEIDs)
//   npm run db:seed:synthetic          + dev schools + 300 synthetic profiles + recompute (dev only)
import { getDb } from "../lib/db";
import { onNetlify } from "../lib/env";
import { recompute } from "../lib/recompute";
import { seedCuratedFirms, seedWorldUniversities } from "../lib/refdata";
import { seedDevSchools, seedTaxonomy } from "../lib/seed";
import { seedSynthetic } from "../lib/synthetic";

async function main() {
  const args = new Set(process.argv.slice(2));
  const synthetic = args.has("--synthetic");
  if (synthetic && (onNetlify() || (process.env.NODE_ENV === "production" && process.env.EXITS_E2E !== "1"))) throw new Error("Refusing to seed synthetic profiles in production");
  const db = await getDb();
  console.log("taxonomy:", await seedTaxonomy(db));
  console.log("curated firms:", await seedCuratedFirms(db));
  if (args.has("--dev-schools") || synthetic) console.log("dev schools:", await seedDevSchools(db));
  console.log("world universities:", await seedWorldUniversities(db));
  if (synthetic) {
    console.log("synthetic profiles:", await seedSynthetic(db));
    console.log("recompute:", await recompute(db, { includeSynthetic: true }));
  }
}

main().then(
  () => process.exit(0),
  (err) => {
    console.error(err);
    process.exit(1);
  },
);
