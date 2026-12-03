import { NextResponse } from "next/server";
// Magic-link handling (D-051).
// GET only forwards to the /verify page and never uses the token: email security scanners open links
// in incoming mail, and a GET that signed in used the link up before the person clicked it.
// POST (the button on /verify) uses the token, starts a session and keeps full views unlocked for contributors.
import { completeEmailVerification, tokenAlreadyUsedBy } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { siteUrl } from "@/lib/env";
import { countEvent } from "@/lib/events";
import { hasProfile } from "@/lib/account";
import { currentUserId, setSessionCookie, setUnlockCookie } from "@/lib/session";
import { safeNext } from "@/lib/verify";
import { CLUB_COOKIE, joinClub } from "@/lib/clubs";
import { cookies } from "next/headers";

const NO_STORE = { "cache-control": "no-store", "netlify-cdn-cache-control": "no-store" };

function redirect(to: string, base: URL) {
  return NextResponse.redirect(new URL(to, base), { status: 303, headers: NO_STORE });
}

/** Links sent before D-051 point here: send them to the button page with the same token. */
export async function GET(req: Request) {
  const url = new URL(req.url);
  const q = new URLSearchParams();
  const token = url.searchParams.get("token");
  const next = url.searchParams.get("next");
  if (token) q.set("token", token);
  if (next) q.set("next", next);
  const query = q.toString();
  return redirect(query ? `/verify?${query}` : "/verify", url);
}

/** A form post from another site is refused, so nobody can sign a visitor into the wrong account. */
function sameSite(req: Request, url: URL): boolean {
  const origin = req.headers.get("origin");
  if (!origin || origin === "null") return true;
  return origin === url.origin || origin === new URL(siteUrl()).origin;
}

export async function POST(req: Request) {
  const url = new URL(req.url);
  if (!sameSite(req, url)) return new Response("Forbidden", { status: 403, headers: NO_STORE });
  const form = await req.formData().catch(() => null);
  const token = String(form?.get("token") ?? "");
  const dest = safeNext(String(form?.get("next") ?? ""));
  const db = await getDb();
  const now = new Date();
  const userId = token ? await completeEmailVerification(db, token, now) : null;
  if (!userId) {
    // A second press of the button by someone the first press already signed in.
    const current = await currentUserId();
    if (token && current && (await tokenAlreadyUsedBy(db, token, current, now))) return redirect(dest, url);
    return redirect("/login?error=expired", url);
  }
  await setSessionCookie(userId);
  if (await hasProfile(db, userId)) await setUnlockCookie();
  await countEvent(db, "verify_complete");
  // Came through a club invite before adding a path: join the club now that the email is confirmed (D-058).
  const jar = await cookies();
  const clubCode = jar.get(CLUB_COOKIE)?.value;
  if (clubCode) {
    jar.delete(CLUB_COOKIE);
    const club = await joinClub(db, userId, clubCode);
    if (club && dest.startsWith("/account")) return redirect(`/clubs/${club.slug}?joined=1`, url);
  }
  return redirect(dest, url);
}
