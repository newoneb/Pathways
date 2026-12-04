// What happens once someone proves their email, by the link's button (D-051) or the typed code (D-073):
// this browser gets the session, contributors keep full views, and a pending club join goes through.
import { cookies } from "next/headers";
import { hasProfile } from "./account";
import { CLUB_COOKIE, joinClub } from "./clubs";
import type { Db } from "./db";
import { siteUrl } from "./env";
import { countEvent } from "./events";
import { setSessionCookie, setUnlockCookie } from "./session";

/** A form or fetch from another site is refused, so nobody can sign a visitor into the wrong account. */
export function sameOrigin(req: Request): boolean {
  const origin = req.headers.get("origin");
  if (!origin || origin === "null") return true;
  return origin === new URL(req.url).origin || origin === new URL(siteUrl()).origin;
}

/** Signs this browser in as `userId` and returns where to send them (`dest`, or their new club). */
export async function finishSignIn(db: Db, userId: string, dest: string): Promise<string> {
  await setSessionCookie(userId);
  if (await hasProfile(db, userId)) await setUnlockCookie();
  await countEvent(db, "verify_complete");
  // Came through a club invite before adding a path: join the club now that the email is confirmed (D-058).
  const jar = await cookies();
  const clubCode = jar.get(CLUB_COOKIE)?.value;
  if (clubCode) {
    jar.delete(CLUB_COOKIE);
    const club = await joinClub(db, userId, clubCode);
    if (club && dest.startsWith("/account")) return `/clubs/${club.slug}?joined=1`;
  }
  return dest;
}
