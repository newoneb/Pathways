// Token-protected reminder run (daily scheduled function). Same token as recompute.
import { timingSafeEqual } from "node:crypto";
import { getDb } from "@/lib/db";
import { sendReminders } from "@/lib/reminders";

export async function POST(req: Request) {
  const expected = process.env.RECOMPUTE_TOKEN;
  const given = req.headers.get("x-recompute-token") ?? "";
  if (!expected || expected.length !== given.length || !timingSafeEqual(Buffer.from(expected), Buffer.from(given))) return new Response("Not found", { status: 404 });
  return Response.json(await sendReminders(await getDb()));
}
