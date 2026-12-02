import { NextResponse } from "next/server";
// Magic-link landing: verifies the token, starts a session, and keeps full views unlocked for contributors.
import { completeEmailVerification } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { countEvent } from "@/lib/events";
import { hasProfile } from "@/lib/account";
import { setSessionCookie, setUnlockCookie } from "@/lib/session";

export async function GET(req: Request) {
  const url = new URL(req.url);
  const token = url.searchParams.get("token") ?? "";
  const db = await getDb();
  const userId = token ? await completeEmailVerification(db, token, new Date()) : null;
  if (!userId) return NextResponse.redirect(new URL("/login?error=expired", url), 303);
  await setSessionCookie(userId);
  if (await hasProfile(db, userId)) await setUnlockCookie();
  await countEvent(db, "verify_complete");
  // Only same-site paths from our own list, so the link can't be turned into an open redirect.
  const next = url.searchParams.get("next");
  const dest = next && ["/checkin", "/tracker", "/wrapped", "/account/path"].includes(next) ? next : "/account?verified=1";
  return NextResponse.redirect(new URL(dest, url), 303);
}
