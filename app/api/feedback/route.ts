// "Did this change your plans?" answers (D-064). Anonymous: nothing about the person is stored.
import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { cleanFeedback, saveFeedback } from "@/lib/feedback";
import { clientIp, rateLimit } from "@/lib/ratelimit";

export async function POST(req: Request) {
  const db = await getDb();
  // The IP is used only as a rate-limit bucket key and is never written next to the answer.
  const limit = await rateLimit(db, `feedback:${clientIp(req.headers)}`, 20, 60 * 60 * 1000);
  if (!limit.ok) return NextResponse.json({ ok: false, error: "Too many answers from here. Try again later." }, { status: 429 });
  let body: Record<string, unknown> = {};
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ ok: false, error: "Bad request" }, { status: 400 });
  }
  const f = cleanFeedback(body);
  if (!f) return NextResponse.json({ ok: false, error: "Pick an answer." }, { status: 400 });
  await saveFeedback(db, f);
  return NextResponse.json({ ok: true });
}
