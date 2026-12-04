// Loads the official U.S. reference lists into orgs and schools (lib/official.ts):
//   SEC listed companies, FDIC banks, IPEDS colleges, CMS hospitals, O*NET occupations and job titles.
//   npm run db:import                  refresh sources older than 30 days
//   npm run db:import -- --force       refresh everything now
//   npm run db:import -- --only=fdic   one source (sec | fdic | ipeds | cms | onet)
// Runs in the Netlify production build (where these sites are reachable). A failed source is
// logged and recorded in data_imports, and the build continues: the site works without them.
import { getDb } from "../lib/db";
import { importOnet } from "../lib/occupations";
import { defaultFetcher, importCms, importFdic, importIpeds, importSec } from "../lib/official";
import { lastImport, recordImport } from "../lib/refdata";

const MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000;
// Bumped when a loader's logic changes, so the next deploy re-runs it even if its data is recent
// (D-066 re-types SEC companies by industry). Recorded after "#" in the import's version.
const LOGIC: Record<string, string> = { sec: "2", fdic: "1", ipeds: "1", cms: "1", onet: "1" };
const logicOf = (version: string | undefined) => version?.split("#")[1] ?? "1";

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
    cms: () => importCms(db, fetcher),
    onet: () => importOnet(db, fetcher),
  } as const;
  for (const [source, run] of Object.entries(sources)) {
    if (only && only !== source) continue;
    const last = await lastImport(db, source);
    const fresh = last?.status === "ok" && now.getTime() - last.importedAt.getTime() < MAX_AGE_MS && logicOf(last.version) === LOGIC[source];
    if (!force && fresh) {
      console.log(`[import] ${source}: up to date (${last.rows} rows, ${last.importedAt.toISOString().slice(0, 10)})`);
      continue;
    }
    const started = Date.now();
    try {
      const rows = await run();
      await recordImport(db, source, `${now.toISOString().slice(0, 10)}#${LOGIC[source]}`, rows, "ok");
      console.log(`[import] ${source}: ${rows} rows added or updated in ${Math.round((Date.now() - started) / 1000)}s`);
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      await recordImport(db, source, `${now.toISOString().slice(0, 10)}#${LOGIC[source]}`, 0, "failed", message);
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
