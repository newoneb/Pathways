// Sign-in with the 6-digit code from the email (D-073). For when the link would open somewhere else: a mail
// app's own browser, or a phone when you asked on a laptop. It signs in the browser that sends the code.
import { completeEmailCode } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { clientIp, rateLimit } from "@/lib/ratelimit";
import { finishSignIn, sameOrigin } from "@/lib/signin";
import { classifyEmail, cleanSignInCode, safeNext } from "@/lib/verify";

const NO_STORE = { "cache-control": "no-store", "netlify-cdn-cache-control": "no-store" };
const fail = (error: string, status = 400) => Response.json({ ok: false, error }, { status, headers: NO_STORE });

export async function POST(req: Request) {
  if (!sameOrigin(req)) return fail("Forbidden", 403);
  const body = (await req.json().catch(() => ({}))) as { email?: string; code?: string; next?: string };
  const email = (body.email ?? "").trim().toLowerCase();
  try {
    classifyEmail(email);
  } catch {
    return fail("Enter the email address the code was sent to.");
  }
  const code = cleanSignInCode(body.code);
  if (!code) return fail("Enter the 6 digits from the email.");
  const db = await getDb();
  const now = new Date();
  const ipOk = (await rateLimit(db, `code:${clientIp(req.headers)}`, 20, 3_600_000, now)).ok;
  const emailOk = (await rateLimit(db, `code-email:${email}`, 10, 3_600_000, now)).ok;
  if (!ipOk || !emailOk) return fail("Too many tries. Use the link in the email, or try again in an hour.", 429);
  const r = await completeEmailCode(db, email, code, now);
  if (!r.ok) return fail(r.reason === "wrong" ? "That code doesn't match. Check the most recent email from us." : "That code has expired or was already used. Ask for a new one.");
  return Response.json({ ok: true, to: await finishSignIn(db, r.userId, safeNext(body.next)) }, { headers: NO_STORE });
}
