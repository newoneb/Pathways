// F1: validate and store a submission (profile, positions, attempts). Unknown firm/group/role names
// are normalized (§15); anything under 0.8 confidence is stored against a "pending review"
// placeholder and queued for an admin. Simple anomaly checks open a moderation flag (§10).
import { eq, inArray } from "drizzle-orm";
import * as t from "../db/schema";
import { startEmailVerification } from "./auth";
import type { Db } from "./db";
import type { LlmSuggest } from "./llm";
import { findOrAddOrg, matchRole, orgTypeOf } from "./auto-match";
import { AUTO_ACCEPT, normalizeName, type Kind } from "./normalize";
import { COMP_BANDS, DEGREE_LEVELS, GPA_BANDS, HOURS_BANDS, INTERESTS, OFFER_DECISIONS, OFFER_REASONS, OUTCOMES, STAGES } from "./taxonomy";
import { classifyEmail } from "./verify";

export const PENDING_SLUG = "pending-review";
const MAX_POSITIONS = 10;
const MAX_ATTEMPTS = 10;

export type PositionInput = {
  orgId?: number | null;
  orgName?: string;
  groupId?: number | null;
  groupName?: string;
  roleId?: number | null;
  roleName?: string;
  cityId?: number | null;
  startYear: number;
  endYear?: number | null;
  compBand?: string | null;
  satisfaction?: number | null;
  hoursBand?: string | null;
  // The employer's kind from a trusted source (an admin import's industry label); ignored for self-submissions.
  orgTypeHint?: string | null;
};
export type AttemptInput = { trackId: number; cycleYear: number; stageReached: string; outcome: string; nextPositionIndex?: number | null };
export type OfferInput = { orgId: number; orgName?: string; roleId?: number | null; trackId?: number | null; cycleYear: number; decision: string; reasons: string[]; compBand?: string | null };
const MAX_OFFERS = 10;
export type SubmissionInput = {
  email: string;
  attest13: boolean;
  attestAdultOrEnrolled: boolean;
  schoolId: number | null;
  gradYear: number;
  degreeLevel: string;
  majorCip2: string;
  secondMajorCip2?: string | null;
  gpaBand: string | null; // null only for admin-entered records with the GPA not known (D-052)
  interests: string[];
  positions: PositionInput[];
  attempts: AttemptInput[];
  referral?: string | null;
  /** First tagged link that brought this person (D-072); set by the submit route from its cookie, never from the form. */
  via?: string | null;
  offers?: OfferInput[]; // D-040: offers received, accepted and declined, with reasons from a fixed list
  originalTrackId?: number | null; // what they aimed for when they started college
  remindersOptIn?: boolean; // opt-in: a yearly email asking how things are going
};

const isInt = (v: unknown, min: number, max: number): v is number => typeof v === "number" && Number.isInteger(v) && v >= min && v <= max;
const optStr = (v: unknown, max = 120) => (typeof v === "string" && v.trim() ? v.trim().slice(0, max) : undefined);

/** Validates untrusted JSON. Returns field-level errors a person can act on. */
/** True for the values an admin form sends when a contributor's GPA isn't known (D-052). */
export const gpaUnknown = (v: unknown) => v === null || v === undefined || v === "" || v === "unknown";

export function validateSubmission(raw: unknown, now: Date, opts: { gpaOptional?: boolean } = {}): { ok: true; value: SubmissionInput } | { ok: false; errors: string[] } {
  const errors: string[] = [];
  const r = (raw ?? {}) as Record<string, unknown>;
  const year = now.getUTCFullYear();

  const email = typeof r.email === "string" ? r.email.trim().toLowerCase() : "";
  try {
    classifyEmail(email);
  } catch {
    errors.push("Enter a valid email address.");
  }
  // §14.7: accounts require 13+, submissions require 18+ or current college enrollment.
  if (r.attest13 !== true) errors.push("You must be at least 13 to create an account.");
  if (r.attestAdultOrEnrolled !== true) errors.push("Submissions require being 18+ or currently enrolled in college.");
  if (!(r.schoolId === null || r.schoolId === undefined || isInt(r.schoolId, 1, 1e9))) errors.push("Pick your school from the list.");
  if (!isInt(r.gradYear, 1960, year + 6)) errors.push("Graduation year looks wrong.");
  if (!DEGREE_LEVELS.includes(r.degreeLevel as never)) errors.push("Pick a degree level.");
  if (typeof r.majorCip2 !== "string" || !/^\d{2}$/.test(r.majorCip2)) errors.push("Pick a major.");
  if (r.secondMajorCip2 != null && (typeof r.secondMajorCip2 !== "string" || !/^\d{2}$/.test(r.secondMajorCip2))) errors.push("Second major looks wrong.");
  const gpaMissing = opts.gpaOptional && gpaUnknown(r.gpaBand);
  if (!gpaMissing && !GPA_BANDS.includes(r.gpaBand as never)) errors.push("Pick a GPA band.");
  const interests = Array.isArray(r.interests) ? r.interests.filter((i): i is string => typeof i === "string") : [];
  if (interests.length > 5 || interests.some((i) => !INTERESTS.includes(i as never))) errors.push("Pick up to 5 interests from the list.");

  const positionsRaw = Array.isArray(r.positions) ? (r.positions as Record<string, unknown>[]) : [];
  if (positionsRaw.length > MAX_POSITIONS) errors.push(`At most ${MAX_POSITIONS} positions.`);
  const positions: PositionInput[] = positionsRaw.slice(0, MAX_POSITIONS).map((p, i) => {
    const pos: PositionInput = {
      orgId: isInt(p.orgId, 1, 1e9) ? p.orgId : null,
      orgName: optStr(p.orgName),
      groupId: isInt(p.groupId, 1, 1e9) ? p.groupId : null,
      groupName: optStr(p.groupName),
      roleId: isInt(p.roleId, 1, 1e9) ? p.roleId : null,
      roleName: optStr(p.roleName),
      cityId: isInt(p.cityId, 1, 1e9) ? p.cityId : null,
      startYear: p.startYear as number,
      endYear: p.endYear == null ? null : (p.endYear as number),
      compBand: optStr(p.compBand) ?? null,
      satisfaction: p.satisfaction == null ? null : (p.satisfaction as number),
      hoursBand: optStr(p.hoursBand) ?? null,
      orgTypeHint: optStr(p.orgTypeHint, 20) ?? null,
    };
    const n = i + 1;
    if (!pos.orgId && !pos.orgName) errors.push(`Position ${n}: add the organization.`);
    if (!pos.roleId && !pos.roleName) errors.push(`Position ${n}: add the role.`);
    if (!isInt(pos.startYear, 1960, year + 2)) errors.push(`Position ${n}: start year looks wrong.`);
    if (pos.endYear !== null && (!isInt(pos.endYear, 1960, year + 2) || pos.endYear! < pos.startYear)) errors.push(`Position ${n}: end year looks wrong.`);
    if (pos.compBand && !COMP_BANDS.includes(pos.compBand as never)) errors.push(`Position ${n}: pick a pay band from the list.`);
    if (pos.hoursBand && !HOURS_BANDS.includes(pos.hoursBand as never)) errors.push(`Position ${n}: pick an hours band from the list.`);
    if (pos.satisfaction !== null && !isInt(pos.satisfaction, 1, 5)) errors.push(`Position ${n}: satisfaction is 1 to 5.`);
    return pos;
  });

  const attemptsRaw = Array.isArray(r.attempts) ? (r.attempts as Record<string, unknown>[]) : [];
  if (attemptsRaw.length > MAX_ATTEMPTS) errors.push(`At most ${MAX_ATTEMPTS} attempts.`);
  const attempts: AttemptInput[] = attemptsRaw.slice(0, MAX_ATTEMPTS).map((a, i) => {
    const n = i + 1;
    const att: AttemptInput = {
      trackId: a.trackId as number,
      cycleYear: a.cycleYear as number,
      stageReached: a.stageReached as string,
      outcome: a.outcome as string,
      nextPositionIndex: a.nextPositionIndex == null ? null : (a.nextPositionIndex as number),
    };
    if (!isInt(att.trackId, 1, 1e9)) errors.push(`Attempt ${n}: pick what you tried for.`);
    if (!isInt(att.cycleYear, 1960, year + 1)) errors.push(`Attempt ${n}: recruiting year looks wrong.`);
    if (!STAGES.includes(att.stageReached as never)) errors.push(`Attempt ${n}: pick how far you got.`);
    if (!OUTCOMES.includes(att.outcome as never)) errors.push(`Attempt ${n}: pick how it turned out.`);
    if (att.nextPositionIndex !== null && !isInt(att.nextPositionIndex, 0, positions.length - 1)) errors.push(`Attempt ${n}: "what you did next" must be one of your positions.`);
    return att;
  });
  const offersRaw = Array.isArray(r.offers) ? (r.offers as Record<string, unknown>[]) : [];
  if (offersRaw.length > MAX_OFFERS) errors.push(`At most ${MAX_OFFERS} offers.`);
  const offers: OfferInput[] = offersRaw.slice(0, MAX_OFFERS).map((o, i) => {
    const n = i + 1;
    const reasons = Array.isArray(o.reasons) ? [...new Set(o.reasons.filter((x): x is string => typeof x === "string"))] : [];
    const off: OfferInput = {
      orgId: (isInt(o.orgId, 1, 1e9) ? o.orgId : 0) as number, // 0: typed name, resolved on save (D-059)
      orgName: optStr(o.orgName, 120),
      roleId: isInt(o.roleId, 1, 1e9) ? o.roleId : null,
      trackId: isInt(o.trackId, 1, 1e9) ? o.trackId : null,
      cycleYear: o.cycleYear as number,
      decision: o.decision as string,
      reasons,
      compBand: optStr(o.compBand) ?? null,
    };
    if (!isInt(off.orgId, 1, 1e9) && !off.orgName) errors.push(`Offer ${n}: add the employer.`);
    if (!isInt(off.cycleYear, 1960, year + 1)) errors.push(`Offer ${n}: year looks wrong.`);
    if (!OFFER_DECISIONS.includes(off.decision as never)) errors.push(`Offer ${n}: pick what you decided.`);
    if (reasons.length > 3 || reasons.some((x) => !OFFER_REASONS.includes(x as never))) errors.push(`Offer ${n}: pick up to 3 reasons from the list.`);
    if (off.compBand && !COMP_BANDS.includes(off.compBand as never)) errors.push(`Offer ${n}: pick a pay band from the list.`);
    return off;
  });
  const originalTrackId = r.originalTrackId == null || r.originalTrackId === "" ? null : r.originalTrackId;
  if (originalTrackId !== null && !isInt(originalTrackId, 1, 1e9)) errors.push("Pick what you first aimed for from the list.");
  if (positions.length === 0 && attempts.length === 0 && offers.length === 0) errors.push("Add at least one position, attempt or offer.");
  const pairs = new Set(attempts.map((a) => `${a.trackId}|${a.cycleYear}`));
  if (pairs.size !== attempts.length) errors.push("Each track can be listed once per recruiting year.");

  if (errors.length) return { ok: false, errors };
  return {
    ok: true,
    value: {
      email,
      attest13: true,
      attestAdultOrEnrolled: true,
      schoolId: (r.schoolId as number | null) ?? null,
      gradYear: r.gradYear as number,
      degreeLevel: r.degreeLevel as string,
      majorCip2: r.majorCip2 as string,
      secondMajorCip2: (r.secondMajorCip2 as string | null) ?? null,
      gpaBand: gpaMissing ? null : (r.gpaBand as string),
      interests: Array.from(new Set(interests)),
      positions,
      attempts,
      referral: optStr(r.referral, 60) ?? null,
      offers,
      originalTrackId: originalTrackId as number | null,
      remindersOptIn: r.remindersOptIn === true,
    },
  };
}

/** Anomalies worth a human look (spec §10). Flagged profiles stay out of aggregates until resolved. */
export function anomalies(v: SubmissionInput): string[] {
  const reasons: string[] = [];
  const perYear = new Map<number, number>();
  for (const p of v.positions) perYear.set(p.startYear, (perYear.get(p.startYear) ?? 0) + 1);
  if ([...perYear.values()].some((c) => c > 3)) reasons.push("more than 3 positions starting in one year");
  if (v.positions.some((p) => p.startYear < v.gradYear - 8)) reasons.push("position starts long before graduation");
  if (v.attempts.filter((a) => a.outcome === "offer_accepted").length > 3) reasons.push("more than 3 accepted offers");
  return reasons;
}

async function idFor(db: Db, kind: Kind, slugTable: "orgs" | "roles"): Promise<number> {
  const table = slugTable === "orgs" ? t.orgs : t.roles;
  const [row] = await db.select({ id: table.id }).from(table).where(eq(table.slug, PENDING_SLUG));
  if (!row) throw new Error(`Taxonomy placeholder "${PENDING_SLUG}" missing for ${kind}; run the seed`);
  return row.id;
}


type Resolved = { orgId: number; groupId: number | null; roleId: number; queue: { kind: Kind; raw: string; candidates: { id: number; label: string; score: number }[] }[] };

/**
 * Resolves typed names to taxonomy ids and checks referenced ids exist. Employers not in the directory are added
 * (D-055); titles no rule or close match explains go to the review queue. `trusted` (admin-entered records) lets
 * an import's industry label set a new employer's kind.
 */
async function resolvePath(db: Db, v: Pick<SubmissionInput, "positions" | "attempts" | "offers" | "originalTrackId">, llm?: LlmSuggest | null, trusted = false): Promise<Resolved[]> {
  const deps = { llm };
  const resolved: Resolved[] = [];
  for (const p of v.positions) {
    const queue: Resolved["queue"] = [];
    let orgId = p.orgId ?? null;
    if (orgId) {
      const [exists] = await db.select({ id: t.orgs.id }).from(t.orgs).where(eq(t.orgs.id, orgId));
      if (!exists) orgId = null;
    }
    if (!orgId && p.orgName) {
      const r = await normalizeName(db, "org", p.orgName, { llm: deps.llm });
      if (r.id && r.confidence >= AUTO_ACCEPT) orgId = r.id;
      else orgId = await findOrAddOrg(db, p.orgName, trusted ? (p.orgTypeHint ?? null) : null);
      if (!orgId) queue.push({ kind: "org", raw: p.orgName, candidates: r.candidates });
    }
    let roleId = p.roleId ?? null;
    if (!roleId && p.roleName) {
      const m = await matchRole(db, p.roleName, await orgTypeOf(db, orgId), deps.llm);
      if (m.id) roleId = m.id;
      else queue.push({ kind: "role", raw: p.roleName, candidates: m.candidates });
    }
    let groupId = p.groupId ?? null;
    if (groupId && orgId) {
      const [g] = await db.select({ orgId: t.orgGroups.orgId }).from(t.orgGroups).where(eq(t.orgGroups.id, groupId));
      if (!g || g.orgId !== orgId) groupId = null;
    }
    if (!groupId && p.groupName && orgId) {
      const r = await normalizeName(db, "group", p.groupName, { orgId, llm: deps.llm });
      if (r.id && r.confidence >= AUTO_ACCEPT) groupId = r.id;
      else queue.push({ kind: "group", raw: p.groupName, candidates: r.candidates });
    }
    resolved.push({ orgId: orgId ?? (await idFor(db, "org", "orgs")), groupId, roleId: roleId ?? (await idFor(db, "role", "roles")), queue });
  }
  const trackIds = [...v.attempts.map((a) => a.trackId), ...(v.originalTrackId ? [v.originalTrackId] : []), ...(v.offers ?? []).map((o) => o.trackId).filter((x): x is number => Boolean(x))];
  // Offers from a firm typed by name: match it or add it, like jobs (D-055, D-059).
  for (const o of v.offers ?? []) {
    if (o.orgId || !o.orgName) continue;
    const r = await normalizeName(db, "org", o.orgName, { llm: deps.llm });
    const id = r.id && r.confidence >= AUTO_ACCEPT ? r.id : await findOrAddOrg(db, o.orgName, null);
    if (!id) throw new Error("Unknown offer employer");
    o.orgId = id;
  }
  const offerOrgIds = (v.offers ?? []).map((o) => o.orgId);
  if (offerOrgIds.length) {
    const okOrgs = new Set((await db.select({ id: t.orgs.id }).from(t.orgs).where(inArray(t.orgs.id, offerOrgIds))).map((r) => r.id));
    if (offerOrgIds.some((id) => !okOrgs.has(id))) throw new Error("Unknown offer employer");
  }
  const known = trackIds.length ? new Set((await db.select({ id: t.tracks.id }).from(t.tracks).where(inArray(t.tracks.id, trackIds))).map((r) => r.id)) : new Set<number>();
  if (trackIds.some((id) => !known.has(id))) throw new Error("Unknown track");

  return resolved;
}

/** Writes positions, attempts, offers and the original ambition for a profile. Returns names queued for review. */
async function writePathRows(tx: Db, profileId: number, v: Pick<SubmissionInput, "positions" | "attempts" | "offers" | "originalTrackId" | "gradYear">, resolved: Resolved[]): Promise<number> {
  const profile = { id: profileId };
    const positionIds: number[] = [];
    let queued = 0;
    for (let i = 0; i < v.positions.length; i++) {
      const p = v.positions[i];
      const r = resolved[i];
      const [row] = await tx
        .insert(t.positions)
        .values({ profileId: profile.id, orgId: r.orgId, orgGroupId: r.groupId, roleId: r.roleId, cityId: p.cityId ?? null, startYear: p.startYear, endYear: p.endYear ?? null, compBand: p.compBand ?? null, satisfaction: p.satisfaction ?? null, hoursBand: p.hoursBand ?? null })
        .returning({ id: t.positions.id });
      positionIds.push(row.id);
      for (const q of r.queue) {
        await tx.insert(t.normalizationQueue).values({ kind: q.kind, rawText: q.raw, positionId: row.id, candidates: q.candidates, confidence: q.candidates[0]?.score ?? 0 });
        queued++;
      }
    }
    for (const a of v.attempts) {
      await tx.insert(t.attempts).values({
        profileId: profile.id,
        trackId: a.trackId,
        cycleYear: a.cycleYear,
        stageReached: a.stageReached as never,
        outcome: a.outcome as never,
        nextPositionId: a.nextPositionIndex != null ? positionIds[a.nextPositionIndex] : null,
      });
    }
    if (v.originalTrackId) await tx.insert(t.intentions).values({ profileId: profile.id, trackId: v.originalTrackId, kind: "original", asOfYear: Math.max(1960, v.gradYear - 4) });
    for (const o of v.offers ?? []) {
      await tx.insert(t.offers).values({ profileId: profile.id, orgId: o.orgId, roleId: o.roleId ?? null, trackId: o.trackId ?? null, cycleYear: o.cycleYear, decision: o.decision as never, reasons: o.reasons, compBand: o.compBand ?? null });
    }
  return queued;
}

export type SaveResult = { userId: string; profileId: number; token: string; code: string; queued: number; flagged: boolean };
/** How a record entered Exits (D-040, D-043). Self-submissions use the defaults. */
export type EntryMeta = { source: "self" | "founder" | "csv" | "enrichment"; provenance: "self_reported" | "founder_entered" | "evidence_verified"; reviewStatus: "approved" | "pending"; enteredBy: string | null; consentEvidence?: string | null };
export const SELF_ENTRY: EntryMeta = { source: "self", provenance: "self_reported", reviewStatus: "approved", enteredBy: null };
/** Founder-entered contributors without an email get an undeliverable placeholder (.invalid is reserved). */
export const PLACEHOLDER_DOMAIN = "founder-entered.invalid";
export const isPlaceholderEmail = (email: string) => email.endsWith(`@${PLACEHOLDER_DOMAIN}`);

export async function saveSubmission(db: Db, v: SubmissionInput, deps: { now: Date; llm?: LlmSuggest | null; entry?: EntryMeta }): Promise<SaveResult> {
  const entry = deps.entry ?? SELF_ENTRY;
  const now = deps.now;
  const resolved = await resolvePath(db, v, deps.llm, entry.source !== "self");

  return db.transaction(async (tx) => {
    const emailType = isPlaceholderEmail(v.email) ? "personal" : classifyEmail(v.email);
    const [user] = await tx
      .insert(t.users)
      .values({ email: v.email, emailType, remindersOptIn: v.remindersOptIn ?? false })
      .onConflictDoUpdate({ target: t.users.email, set: { emailType } })
      .returning({ id: t.users.id });
    const [profile] = await tx
      .insert(t.profiles)
      .values({
        userId: user.id,
        schoolId: v.schoolId,
        gradYear: v.gradYear,
        degreeLevel: v.degreeLevel as never,
        majorCip2: v.majorCip2,
        secondMajorCip2: v.secondMajorCip2 ?? null,
        gpaBand: v.gpaBand as never,
        interests: v.interests,
        referral: v.referral ?? null,
        via: v.via ?? null,
        source: entry.source,
        provenance: entry.provenance,
        reviewStatus: entry.reviewStatus,
        enteredBy: entry.enteredBy,
      })
      .returning({ id: t.profiles.id, userId: t.profiles.userId });
    if (v.remindersOptIn) await tx.update(t.users).set({ remindersOptIn: true }).where(eq(t.users.id, profile.userId));
    // Consent record (D-040): every contribution says how it was given.
    await tx.insert(t.consents).values({ userId: profile.userId, profileId: profile.id, kind: entry.source === "self" ? "contribute" : "founder_entry", method: entry.source === "self" ? "web_form" : entry.source === "csv" ? "csv_import" : "founder_recorded", evidence: entry.consentEvidence ?? null, grantedAt: now });
    if (v.remindersOptIn) await tx.insert(t.consents).values({ userId: profile.userId, profileId: profile.id, kind: "reminders", method: entry.source === "self" ? "web_form" : "founder_recorded", grantedAt: now });


    // Ages are attested, never stored as birthdates (ARCHITECTURE.md §3).
    await tx.update(t.users).set({ attested13PlusAt: now, attestedAdultOrEnrolledAt: now }).where(eq(t.users.id, profile.userId));

    const queued = await writePathRows(tx as unknown as Db, profile.id, v, resolved);
    const reasons = anomalies(v);
    if (reasons.length) await tx.insert(t.moderationFlags).values({ targetType: "profile", targetId: String(profile.id), reason: reasons.join("; ") });

    // Issue the verification link for THIS submission (D-014). This also sets the email type.
    if (isPlaceholderEmail(v.email)) return { userId: profile.userId, profileId: profile.id, token: "", code: "", queued, flagged: reasons.length > 0 };
    const { userId, token, code } = await startEmailVerification(tx as unknown as Db, v.email, now, { profileId: profile.id });
    return { userId, profileId: profile.id, token, code, queued, flagged: reasons.length > 0 };
  });
}

/**
 * Progressive profiles (brief §9): adds jobs, attempts, offers or an original ambition to someone's
 * existing path instead of creating a second one. Same validation and name matching as a submission.
 */
export async function appendToProfile(db: Db, profileId: number, v: Pick<SubmissionInput, "positions" | "attempts" | "offers" | "originalTrackId" | "gradYear">, deps: { llm?: LlmSuggest | null } = {}): Promise<{ queued: number }> {
  const resolved = await resolvePath(db, v, deps.llm);
  const existing = await db.select({ trackId: t.attempts.trackId, cycleYear: t.attempts.cycleYear }).from(t.attempts).where(eq(t.attempts.profileId, profileId));
  if (v.attempts.some((a) => existing.some((e) => e.trackId === a.trackId && e.cycleYear === a.cycleYear))) throw new Error("You already have an attempt for that goal and year.");
  return db.transaction(async (tx) => {
    const queued = await writePathRows(tx as unknown as Db, profileId, v, resolved);
    await tx.update(t.profiles).set({ updatedAt: new Date() }).where(eq(t.profiles.id, profileId));
    return { queued };
  });
}
