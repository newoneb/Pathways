// Sign-in: sends a magic link and its 6-digit code (D-073). Rate-limited per network and per email.
import { startEmailVerification } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { sendMagicLink } from "@/lib/email";
import { siteUrl } from "@/lib/env";
import { clientIp, rateLimit } from "@/lib/ratelimit";
import { classifyEmail, magicLinkUrl, safeNext } from "@/lib/verify";

export async function POST(req: Request) {
  const db = await getDb();
  const { email, next } = (await req.json().catch(() => ({}))) as { email?: string; next?: string };
  const normalized = (email ?? "").trim().toLowerCase();
  try {
    classifyEmail(normalized);
  } catch {
    return Response.json({ ok: false, error: "Enter a valid email address." }, { status: 400 });
  }
  const ipOk = (await rateLimit(db, `auth:${clientIp(req.headers)}`, 10, 3_600_000)).ok;
  const emailOk = (await rateLimit(db, `auth-email:${normalized}`, 3, 3_600_000)).ok;
  if (!ipOk || !emailOk) return Response.json({ ok: false, error: "Too many sign-in links requested. Try again in an hour." }, { status: 429 });
  const { token, code } = await startEmailVerification(db, normalized, new Date());
  // Back to where they were (the board, a club invite), when that is one of our own pages.
  const dest = safeNext(next);
  const mail = await sendMagicLink(normalized, magicLinkUrl(siteUrl(), token, dest.startsWith("/account") ? undefined : dest), "login", code);
  return Response.json({ ok: true, sent: mail.sent, devLink: mail.devLink, devCode: mail.devCode });
}
