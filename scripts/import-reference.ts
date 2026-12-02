// Loads the official U.S. reference lists into orgs and schools (lib/official.ts):
//   SEC listed companies, FDIC banks, IPEDS colleges.
//   npm run db:import                  refresh sources older than 30 days
//   npm run db:import -- --force       refresh everything now
//   npm run db:import -- --only=fdic   one source (sec | fdic | ipeds)
// Runs in the Netlify production build (where these sites are reachable). A failed source is
// logged and recorded in data_imports, and the build continues: the site works without them.
import { getDb } from "../lib/db";
import { defaultFetcher, importFdic, importIpeds, importSec } from "../lib/official";
import { lastImport, recordImport } from "../lib/refdata";

const MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000;

async function main() {
  const args = process.argv.slice(2);
  const force = args.includes("--force");
  const only = args.find((a) => a.startsWith("--only="))?.slice(7);
  const db = await getDb();
  const fetcher = defaultFetcher();
  const now = new Date();
  const sources = {
    sec: () => importSec(db, fetcher, now),
    fdic: () => importFdic(db, fetcher),
    ipeds: () => importIpeds(db, fetcher, now),
  } as const;
  for (const [source, run] of Object.entries(sources)) {
    if (only && only !== source) continue;
    const last = await lastImport(db, source);
    if (!force && last?.status === "ok" && now.getTime() - last.importedAt.getTime() < MAX_AGE_MS) {
      console.log(`[import] ${source}: up to date (${last.rows} rows, ${last.importedAt.toISOString().slice(0, 10)})`);
      continue;
    }
    const started = Date.now();
    try {
      const rows = await run();
      await recordImport(db, source, now.toISOString().slice(0, 10), rows, "ok");
      console.log(`[import] ${source}: ${rows} rows added or updated in ${Math.round((Date.now() - started) / 1000)}s`);
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      await recordImport(db, source, now.toISOString().slice(0, 10), 0, "failed", message);
      console.warn(`[import] ${source}: failed, continuing without it: ${message}`);
    }
  }
}

main().then(
  () => process.exit(0),
  (err) => {
    // Even a database error here must not stop a deploy; the build step after this reports real problems.
    console.warn("[import] skipped:", err instanceof Error ? err.message : err);
    process.exit(0);
  },
);
