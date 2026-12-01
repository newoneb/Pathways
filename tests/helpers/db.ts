// Test harness: a fresh in-process Postgres (PGlite) with the current db/schema.ts applied.
// The schema is diffed against an empty database with drizzle-kit's API, so tests never
// depend on generated migration files being up to date.
import { PGlite } from "@electric-sql/pglite";
import { pg_trgm } from "@electric-sql/pglite/contrib/pg_trgm";
import { drizzle, type PgliteDatabase } from "drizzle-orm/pglite";
import { generateDrizzleJson, generateMigration } from "drizzle-kit/api";
import * as schema from "../../db/schema";

export type TestDb = { client: PGlite; db: PgliteDatabase<typeof schema> };

export async function freshDb(): Promise<TestDb> {
  const client = new PGlite({ extensions: { pg_trgm } });
  await client.exec("CREATE EXTENSION IF NOT EXISTS pg_trgm;");
  const statements = await generateMigration(generateDrizzleJson({}), generateDrizzleJson(schema));
  for (const statement of statements) await client.exec(statement);
  return { client, db: drizzle(client, { schema }) };
}
