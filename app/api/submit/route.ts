// F1: accepts a submission, sends its verification link, unlocks full views for 30 days.
import { cookies } from "next/headers";
import { getDb } from "@/lib/db";
import { sendMagicLink } from "@/lib/email";
import { siteUrl } from "@/lib/env";
import { countEvent } from "@/lib/events";
import { defaultLlm } from "@/lib/llm";
import { runMatch } from "@/lib/match";
import { roleNodeLabel } from "@/lib/nodes";
import { schoolTier } from "@/lib/queries";
import { clientIp, rateLimit } from "@/lib/ratelimit";
import { setUnlockCookie } from "@/lib/session";
import { encodeShare } from "@/lib/share";
import { saveSubmission, validateSubmission } from "@/lib/submit";
import { magicLinkUrl } from "@/lib/verify";
import { VIA_COOKIE, cleanVia } from "@/lib/via";

export async function POST(req: Request) {
  const db = await getDb();
  const now = new Date();
  if (!(await rateLimit(db, `submit:${clientIp(req.headers)}`, 5, 3_600_000, now)).ok) {
    return Response.json({ ok: false, errors: ["Too many submissions from this network. Please try again in an hour."] }, { status: 429 });
  }
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return Response.json({ ok: false, errors: ["Couldn't read the form."] }, { status: 400 });
  }
  const v = validateSubmission(body, now);
  if (!v.ok) return Response.json({ ok: false, errors: v.errors }, { status: 400 });

  // The launch play that first brought this person, if they arrived through a tagged link (D-072).
  const via = cleanVia((await cookies()).get(VIA_COOKIE)?.value);
  const saved = await saveSubmission(db, { ...v.value, via }, { now, llm: defaultLlm() });
  const link = magicLinkUrl(siteUrl(), saved.token);
  const mail = await sendMagicLink(v.value.email, link, "submission", saved.code);
  await setUnlockCookie();
  await countEvent(db, "submit_complete", now);

  // The share card: where people with this profile end up (aggregates only, no identifying fields).
  const match = await runMatch(db, {
    schoolTier: await schoolTier(db, v.value.schoolId),
    majorCip2: v.value.majorCip2,
    gpaBand: v.value.gpaBand ?? "",
    interests: v.value.interests,
    gradYear: v.value.gradYear,
    trackId: v.value.attempts[0]?.trackId ?? null,
  });
  const shareToken = match.status === "ok" && match.destinations.length ? encodeShare(match.destinations.slice(0, 3).map((d) => ({ label: roleNodeLabel(d.key), pct: d.pct }))) : null;

  return Response.json({ ok: true, queued: saved.queued, emailSent: mail.sent, devLink: mail.devLink, devCode: mail.devCode, shareToken });
}
