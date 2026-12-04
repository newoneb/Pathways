// One-click stop for firm alert emails (signed link, no sign-in needed).
import { stopAllAlerts, verifyAlertsStop } from "@/lib/alerts";
import { getDb } from "@/lib/db";

export async function GET(req: Request) {
  const url = new URL(req.url);
  const u = url.searchParams.get("u") ?? "";
  const s = url.searchParams.get("s") ?? "";
  if (!/^[0-9a-f-]{36}$/.test(u) || !verifyAlertsStop(u, s)) return new Response("This link isn't valid.", { status: 400 });
  await stopAllAlerts(await getDb(), u);
  return new Response("Done: you won't get firm alerts from Aheadways any more.", { headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store", "netlify-cdn-cache-control": "no-store" } });
}
