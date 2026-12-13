// The demo cohort, run from /admin (D-074): load one school per call (so each call stays well inside the
// server's time limit), turn demo mode on or off (each rebuilds the numbers), or delete it in batches.
// A load can resume: onlyMissing skips schools that already have people (each school loads atomically, D-075).
import { isAdmin } from "@/lib/admin";
import { getDb } from "@/lib/db";
import { DEMO_PER_SCHOOL, DEMO_SCHOOLS, countDemo, deleteDemoBatch, demoSchoolsLoaded, loadDemoSchool, resolveDemoSchools } from "@/lib/demo-cohort";
import { recompute } from "@/lib/recompute";
import { currentUserId } from "@/lib/session";
import { DEMO_MODE, demoInNumbers, forgetSettings, getSetting, setSetting } from "@/lib/settings";
import { sameOrigin } from "@/lib/signin";

export const maxDuration = 26;
const NO_STORE = { "cache-control": "no-store", "netlify-cdn-cache-control": "no-store" };
const json = (body: unknown, status = 200) => Response.json(body, { status, headers: NO_STORE });
const message = (err: unknown) => (err instanceof Error ? err.message : String(err)).slice(0, 300);

export async function POST(req: Request) {
  const db = await getDb();
  if (!sameOrigin(req) || !(await isAdmin(db, await currentUserId()))) return json({ ok: false, error: "Admins only." }, 403);
  const body = (await req.json().catch(() => ({}))) as { action?: string; step?: number; perSchool?: number; onlyMissing?: boolean };
  switch (body.action) {
    case "status": {
      const [people, mode, inNumbers, loaded, resolved] = await Promise.all([countDemo(db), getSetting(db, DEMO_MODE), demoInNumbers(db), demoSchoolsLoaded(db), resolveDemoSchools(db)]);
      // Schools this database's directory has, and how many of them have demo people: a gap means a load stopped early.
      return json({ ok: true, people, mode: mode === "on", inNumbers, schools: DEMO_SCHOOLS.length, schoolsAvailable: resolved.filter((id) => id !== null).length, schoolsLoaded: loaded.length });
    }
    case "load": {
      const step = Math.floor(Number(body.step));
      if (!(step >= 0 && step < DEMO_SCHOOLS.length)) return json({ ok: false, error: "No such school." }, 400);
      const perSchool = Math.min(DEMO_PER_SCHOOL, Math.max(10, Math.floor(Number(body.perSchool) || 200)));
      const next = step + 1 < DEMO_SCHOOLS.length ? step + 1 : null;
      if (body.onlyMissing && (await demoSchoolsLoaded(db)).includes(step)) return json({ ok: true, school: DEMO_SCHOOLS[step].name, written: 0, skipped: true, next });
      try {
        const written = await loadDemoSchool(db, step, { perSchool });
        return json({ ok: true, school: DEMO_SCHOOLS[step].name, written, next });
      } catch (err) {
        return json({ ok: false, error: `${DEMO_SCHOOLS[step].name}: ${message(err)}` }, 500);
      }
    }
    case "show":
    case "hide": {
      await setSetting(db, DEMO_MODE, body.action === "show" ? "on" : "off");
      forgetSettings();
      try {
        const stats = await recompute(db);
        return json({ ok: true, stats, inNumbers: Boolean(stats.demo) });
      } catch (err) {
        return json({ ok: false, error: `Rebuilding the numbers failed: ${message(err)}` }, 500);
      }
    }
    case "delete": {
      const deleted = await deleteDemoBatch(db);
      return json({ ok: true, deleted, remaining: await countDemo(db) });
    }
    default:
      return json({ ok: false, error: "Unknown action." }, 400);
  }
}
