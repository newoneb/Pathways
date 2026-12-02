// Sign-in: sends a magic link. Rate-limited per network and per email.
import { startEmailVerification } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { sendMagicLink } from "@/lib/email";
import { siteUrl } from "@/lib/env";
import { clientIp, rateLimit } from "@/lib/ratelimit";
import { classifyEmail } from "@/lib/verify";

export async function POST(req: Request) {
  const db = await getDb();
  const { email } = (await req.json().catch(() => ({}))) as { email?: string };
  const normalized = (email ?? "").trim().toLowerCase();
  try {
    classifyEmail(normalized);
  } catch {
    return Response.json({ ok: false, error: "Enter a valid email address." }, { status: 400 });
  }
  const ipOk = (await rateLimit(db, `auth:${clientIp(req.headers)}`, 10, 3_600_000)).ok;
  const emailOk = (await rateLimit(db, `auth-email:${normalized}`, 3, 3_600_000)).ok;
  if (!ipOk || !emailOk) return Response.json({ ok: false, error: "Too many sign-in links requested. Try again in an hour." }, { status: 429 });
  const { token } = await startEmailVerification(db, normalized, new Date());
  const mail = await sendMagicLink(normalized, `${siteUrl()}/api/auth/verify?token=${encodeURIComponent(token)}`, "login");
  return Response.json({ ok: true, sent: mail.sent, devLink: mail.devLink });
}
