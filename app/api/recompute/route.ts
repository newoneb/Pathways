// Token-protected recompute trigger (cron, e2e). Disabled unless RECOMPUTE_TOKEN is set.
import { timingSafeEqual } from "node:crypto";
import { getDb } from "@/lib/db";
import { recompute } from "@/lib/recompute";

// Long enough for the demo cohort's numbers (D-074); Netlify allows up to 26 seconds here.
export const maxDuration = 26;

export async function POST(req: Request) {
  const expected = process.env.RECOMPUTE_TOKEN;
  const given = req.headers.get("x-recompute-token") ?? "";
  if (!expected || expected.length !== given.length || !timingSafeEqual(Buffer.from(expected), Buffer.from(given))) {
    return new Response("Not found", { status: 404 });
  }
  return Response.json(await recompute(await getDb()));
}
