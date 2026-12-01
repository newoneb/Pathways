// Applies db/migrations to DATABASE_URL (production) or to the local PGlite database (dev).
//   npm run db:migrate
import { getDb } from "../lib/db";

async function main() {
  const url = process.env.DATABASE_URL;
  if (url) {
    const { Pool } = await import("pg");
    const { drizzle } = await import("drizzle-orm/node-postgres");
    const { migrate } = await import("drizzle-orm/node-postgres/migrator");
    const pool = new Pool({ connectionString: url });
    await migrate(drizzle(pool), { migrationsFolder: "db/migrations" });
    await pool.end();
  } else {
    await getDb(); // PGlite applies migrations when it opens
  }
  console.log("migrations applied");
}

main().then(
  () => process.exit(0),
  (err) => {
    console.error(err);
    process.exit(1);
  },
);
