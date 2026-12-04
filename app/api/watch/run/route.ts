// Token-protected run of the opening watcher (D-068), called hourly by the scheduled function, one step per call
// so each stays inside the server's time limit: ?step=list | boards | discover.
import { timingSafeEqual } from "node:crypto";
import { getDb } from "@/lib/db";
import { defaultFetcher } from "@/lib/official";
import { runWatcher } from "@/lib/watch";

export const maxDuration = 26;

export async function POST(req: Request) {
  const expected = process.env.RECOMPUTE_TOKEN;
  const given = req.headers.get("x-recompute-token") ?? "";
  if (!expected || expected.length !== given.length || !timingSafeEqual(Buffer.from(expected), Buffer.from(given))) return new Response("Not found", { status: 404 });
  const step = new URL(req.url).searchParams.get("step") ?? "";
  if (!["list", "boards", "discover"].includes(step)) return Response.json({ error: "step must be list, boards or discover" }, { status: 400 });
  try {
    return Response.json(await runWatcher(await getDb(), defaultFetcher(step === "list" ? 15_000 : 5_000), step));
  } catch (err) {
    return Response.json({ error: err instanceof Error ? err.message : String(err) }, { status: 502 });
  }
}
