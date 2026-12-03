// Founder data entry (brief §9): an admin records a career history a contributor shared with consent.
import { isAdmin } from "@/lib/admin";
import { getDb } from "@/lib/db";
import { countEvent } from "@/lib/events";
import { defaultLlm } from "@/lib/llm";
import { placeholderEmail } from "@/lib/records";
import { currentUserId } from "@/lib/session";
import { saveSubmission, validateSubmission } from "@/lib/submit";

export async function POST(req: Request) {
  const db = await getDb();
  const adminId = await currentUserId();
  if (!(await isAdmin(db, adminId))) return Response.json({ ok: false, errors: ["Admins only."] }, { status: 403 });
  const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const evidence = typeof body.consentEvidence === "string" ? body.consentEvidence.trim().slice(0, 300) : "";
  if (evidence.length < 4) return Response.json({ ok: false, errors: ["Record how and when the contributor agreed."] }, { status: 400 });
  const provenance = body.provenance === "evidence_verified" ? "evidence_verified" : "founder_entered";
  const email = typeof body.email === "string" && body.email.trim() ? body.email : placeholderEmail();
  const now = new Date();
  const v = validateSubmission({ ...body, email }, now, { gpaOptional: true });
  if (!v.ok) return Response.json({ ok: false, errors: v.errors }, { status: 400 });
  const saved = await saveSubmission(db, v.value, { now, llm: defaultLlm(), entry: { source: "founder", provenance, reviewStatus: "approved", enteredBy: adminId, consentEvidence: evidence } });
  await countEvent(db, "admin_entry", now);
  return Response.json({ ok: true, profileId: saved.profileId, queued: saved.queued, emailSent: false });
}
