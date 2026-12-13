// Token-protected recompute trigger (cron, e2e). Disabled unless RECOMPUTE_TOKEN is set.
// Skips the run when nothing it reads has changed since the last one (D-075); ?force=1 always rebuilds.
import { timingSafeEqual } from "node:crypto";
import { getDb } from "@/lib/db";
import { recompute, recomputeIfChanged } from "@/lib/recompute";

// Long enough for the demo cohort's numbers (D-074); Netlify allows up to 26 seconds here.
export const maxDuration = 26;

export async function POST(req: Request) {
  const expected = process.env.RECOMPUTE_TOKEN;
  const given = req.headers.get("x-recompute-token") ?? "";
  if (!expected || expected.length !== given.length || !timingSafeEqual(Buffer.from(expected), Buffer.from(given))) {
    return new Response("Not found", { status: 404 });
  }
  const db = await getDb();
  const force = new URL(req.url).searchParams.get("force") === "1";
  return Response.json(force ? await recompute(db) : await recomputeIfChanged(db));
}
