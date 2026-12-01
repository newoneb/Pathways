// Regression: Next.js bundles each route separately, so each bundle gets its own copy of lib/db.ts.
// Two PGlite instances on one data folder gave stale reads after a recompute (found in e2e).
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test, vi } from "vitest";

test("every copy of the db module shares one connection per process", async () => {
  process.env.EXITS_DATA_DIR = mkdtempSync(join(tmpdir(), "exits-db-"));
  const first = await import("@/lib/db");
  vi.resetModules();
  const second = await import("@/lib/db");
  expect(first).not.toBe(second); // two module copies, as in two route bundles
  const a = first.getDb();
  expect(second.getDb()).toBe(a);
  await a;
}, 60_000);
