// The demo cohort, run from /admin (D-074): load one school per call (so each call stays well inside the
// server's time limit), turn demo mode on or off (each rebuilds the numbers), or delete it in batches.
import { isAdmin } from "@/lib/admin";
import { getDb } from "@/lib/db";
import { DEMO_PER_SCHOOL, DEMO_SCHOOLS, countDemo, deleteDemoBatch, loadDemoSchool } from "@/lib/demo-cohort";
import { recompute } from "@/lib/recompute";
import { currentUserId } from "@/lib/session";
import { DEMO_MODE, demoInNumbers, forgetSettings, getSetting, setSetting } from "@/lib/settings";
import { sameOrigin } from "@/lib/signin";

export const maxDuration = 26;
const NO_STORE = { "cache-control": "no-store", "netlify-cdn-cache-control": "no-store" };
const json = (body: unknown, status = 200) => Response.json(body, { status, headers: NO_STORE });

export async function POST(req: Request) {
  const db = await getDb();
  if (!sameOrigin(req) || !(await isAdmin(db, await currentUserId()))) return json({ ok: false, error: "Admins only." }, 403);
  const body = (await req.json().catch(() => ({}))) as { action?: string; step?: number; perSchool?: number };
  switch (body.action) {
    case "status":
      return json({ ok: true, people: await countDemo(db), mode: (await getSetting(db, DEMO_MODE)) === "on", inNumbers: await demoInNumbers(db), schools: DEMO_SCHOOLS.length });
    case "load": {
      const step = Math.floor(Number(body.step));
      if (!(step >= 0 && step < DEMO_SCHOOLS.length)) return json({ ok: false, error: "No such school." }, 400);
      const perSchool = Math.min(DEMO_PER_SCHOOL, Math.max(10, Math.floor(Number(body.perSchool) || 200)));
      const written = await loadDemoSchool(db, step, { perSchool });
      return json({ ok: true, school: DEMO_SCHOOLS[step].name, written, next: step + 1 < DEMO_SCHOOLS.length ? step + 1 : null });
    }
    case "show":
    case "hide": {
      await setSetting(db, DEMO_MODE, body.action === "show" ? "on" : "off");
      forgetSettings();
      const stats = await recompute(db);
      return json({ ok: true, stats, inNumbers: Boolean(stats.demo) });
    }
    case "delete": {
      const deleted = await deleteDemoBatch(db);
      return json({ ok: true, deleted, remaining: await countDemo(db) });
    }
    default:
      return json({ ok: false, error: "Unknown action." }, 400);
  }
}
