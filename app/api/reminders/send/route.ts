// Token-protected daily email run: reminders and firm alerts (scheduled function). Same token as recompute.
import { timingSafeEqual } from "node:crypto";
import { getDb } from "@/lib/db";
import { sendAlertDigests } from "@/lib/alerts";
import { sendReminders } from "@/lib/reminders";

export async function POST(req: Request) {
  const expected = process.env.RECOMPUTE_TOKEN;
  const given = req.headers.get("x-recompute-token") ?? "";
  if (!expected || expected.length !== given.length || !timingSafeEqual(Buffer.from(expected), Buffer.from(given))) return new Response("Not found", { status: 404 });
  const db = await getDb();
  // Daily: yearly check-in reminders, and firm alert digests (D-057).
  return Response.json({ reminders: await sendReminders(db), alerts: await sendAlertDigests(db) });
}
