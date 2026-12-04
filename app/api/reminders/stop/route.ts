// One-click unsubscribe from reminder emails (signed link, no sign-in needed).
import { getDb } from "@/lib/db";
import { setReminders } from "@/lib/profile";
import { verifyStop } from "@/lib/reminders";

export async function GET(req: Request) {
  const url = new URL(req.url);
  const u = url.searchParams.get("u") ?? "";
  const s = url.searchParams.get("s") ?? "";
  if (!/^[0-9a-f-]{36}$/.test(u) || !verifyStop(u, s)) return new Response("This link isn't valid.", { status: 400 });
  await setReminders(await getDb(), u, false);
  return new Response("Done: you won't get reminder emails from Aheadways any more.", { headers: { "content-type": "text/plain; charset=utf-8" } });
}
