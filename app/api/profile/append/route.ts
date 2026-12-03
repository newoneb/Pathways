// Progressive profile (brief §9): add jobs, attempts, offers or an original ambition to your own path.
import { getDb } from "@/lib/db";
import { defaultLlm } from "@/lib/llm";
import { latestProfile } from "@/lib/profile";
import { currentUserId } from "@/lib/session";
import { appendToProfile, validateSubmission } from "@/lib/submit";

export async function POST(req: Request) {
  const userId = await currentUserId();
  if (!userId) return Response.json({ ok: false, errors: ["Sign in first."] }, { status: 401 });
  const db = await getDb();
  const profile = await latestProfile(db, userId);
  if (!profile) return Response.json({ ok: false, errors: ["Add your path first."] }, { status: 400 });
  const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const now = new Date();
  // Reuse submission validation with the profile's own background filled in.
  const v = validateSubmission({ ...body, email: "owner@example.edu", attest13: true, attestAdultOrEnrolled: true, schoolId: profile.schoolId, gradYear: profile.gradYear, degreeLevel: profile.degreeLevel, majorCip2: profile.majorCip2, gpaBand: profile.gpaBand, interests: profile.interests }, now, { gpaOptional: true });
  if (!v.ok) return Response.json({ ok: false, errors: v.errors }, { status: 400 });
  try {
    const r = await appendToProfile(db, profile.id, { ...v.value, gradYear: profile.gradYear }, { llm: defaultLlm() });
    return Response.json({ ok: true, queued: r.queued, emailSent: true, profileId: profile.id });
  } catch (err) {
    return Response.json({ ok: false, errors: [(err as Error).message] }, { status: 400 });
  }
}
