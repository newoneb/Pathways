// Database connection. Production (Netlify) uses Postgres via DATABASE_URL (Supabase or Neon, pooled).
// Local dev and e2e use PGlite, an in-process Postgres stored in EXITS_DATA_DIR (ARCHITECTURE.md C1).
import { mkdirSync } from "node:fs";
import type { PgDatabase } from "drizzle-orm/pg-core";
import * as schema from "../db/schema";
import { onNetlify } from "./env";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Db = PgDatabase<any, typeof schema>;

// One connection per process, kept on globalThis. Next.js bundles each route separately, so a
// module-level variable would give every route its own pool or, worse, its own PGlite instance on
// the same data directory (each with a private buffer cache: stale reads and a corrupted folder).
const holder = globalThis as unknown as { __exitsDb?: Promise<Db> };

export function getDb(): Promise<Db> {
  holder.__exitsDb ??= open().catch((err) => {
    holder.__exitsDb = undefined;
    throw err;
  });
  return holder.__exitsDb;
}

async function open(): Promise<Db> {
  const url = process.env.DATABASE_URL;
  if (url) {
    const { Pool } = await import("pg");
    const { drizzle } = await import("drizzle-orm/node-postgres");
    const pool = new Pool({ connectionString: url, max: Number(process.env.DB_POOL_MAX ?? 3) });
    return drizzle(pool, { schema }) as unknown as Db;
  }
  if (onNetlify()) throw new Error("DATABASE_URL is required on Netlify");

  const { PGlite } = await import("@electric-sql/pglite");
  const { pg_trgm } = await import("@electric-sql/pglite/contrib/pg_trgm");
  const { drizzle } = await import("drizzle-orm/pglite");
  const { migrate } = await import("drizzle-orm/pglite/migrator");
  const dir = process.env.EXITS_DATA_DIR ?? ".data/pglite";
  mkdirSync(dir, { recursive: true });
  const client = new PGlite(dir, { extensions: { pg_trgm } });
  const db = drizzle(client, { schema });
  await migrate(db, { migrationsFolder: "db/migrations" });
  return db as unknown as Db;
}

/** Rows from db.execute() for both drivers (node-postgres and PGlite both expose `.rows`). */
export function rowsOf<T>(result: unknown): T[] {
  return ((result as { rows?: T[] }).rows ?? []) as T[];
}
