// F1: validate and store a submission (profile, positions, attempts). Unknown firm/group/role names
// are normalized (§15); anything under 0.8 confidence is stored against a "pending review"
// placeholder and queued for an admin. Simple anomaly checks open a moderation flag (§10).
import { eq, inArray } from "drizzle-orm";
import * as t from "../db/schema";
import { startEmailVerification } from "./auth";
import type { Db } from "./db";
import type { LlmSuggest } from "./llm";
import { AUTO_ACCEPT, normalizeName, type Kind } from "./normalize";
import { COMP_BANDS, DEGREE_LEVELS, GPA_BANDS, HOURS_BANDS, INTERESTS, OUTCOMES, STAGES } from "./taxonomy";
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
};
export type AttemptInput = { trackId: number; cycleYear: number; stageReached: string; outcome: string; nextPositionIndex?: number | null };
export type SubmissionInput = {
  email: string;
  attest13: boolean;
  attestAdultOrEnrolled: boolean;
  schoolId: number | null;
  gradYear: number;
  degreeLevel: string;
  majorCip2: string;
  secondMajorCip2?: string | null;
  gpaBand: string;
  interests: string[];
  positions: PositionInput[];
  attempts: AttemptInput[];
  referral?: string | null;
};

const isInt = (v: unknown, min: number, max: number): v is number => typeof v === "number" && Number.isInteger(v) && v >= min && v <= max;
const optStr = (v: unknown, max = 120) => (typeof v === "string" && v.trim() ? v.trim().slice(0, max) : undefined);

/** Validates untrusted JSON. Returns field-level errors a person can act on. */
export function validateSubmission(raw: unknown, now: Date): { ok: true; value: SubmissionInput } | { ok: false; errors: string[] } {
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
  if (!GPA_BANDS.includes(r.gpaBand as never)) errors.push("Pick a GPA band.");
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
  if (positions.length === 0 && attempts.length === 0) errors.push("Add at least one position or one attempt.");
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
      gpaBand: r.gpaBand as string,
      interests: Array.from(new Set(interests)),
      positions,
      attempts,
      referral: optStr(r.referral, 60) ?? null,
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

export type SaveResult = { userId: string; profileId: number; token: string; queued: number; flagged: boolean };

export async function saveSubmission(db: Db, v: SubmissionInput, deps: { now: Date; llm?: LlmSuggest | null }): Promise<SaveResult> {
  const now = deps.now;
  // Resolve names before writing anything.
  type Resolved = { orgId: number; groupId: number | null; roleId: number; queue: { kind: Kind; raw: string; candidates: { id: number; label: string; score: number }[] }[] };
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
      else queue.push({ kind: "org", raw: p.orgName, candidates: r.candidates });
    }
    let roleId = p.roleId ?? null;
    if (!roleId && p.roleName) {
      const r = await normalizeName(db, "role", p.roleName, { llm: deps.llm });
      if (r.id && r.confidence >= AUTO_ACCEPT) roleId = r.id;
      else queue.push({ kind: "role", raw: p.roleName, candidates: r.candidates });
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
  const trackIds = v.attempts.map((a) => a.trackId);
  const known = trackIds.length ? new Set((await db.select({ id: t.tracks.id }).from(t.tracks).where(inArray(t.tracks.id, trackIds))).map((r) => r.id)) : new Set<number>();
  if (trackIds.some((id) => !known.has(id))) throw new Error("Unknown track");

  return db.transaction(async (tx) => {
    const emailType = classifyEmail(v.email);
    const [user] = await tx
      .insert(t.users)
      .values({ email: v.email, emailType })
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
      })
      .returning({ id: t.profiles.id, userId: t.profiles.userId });

    // Ages are attested, never stored as birthdates (ARCHITECTURE.md §3).
    await tx.update(t.users).set({ attested13PlusAt: now, attestedAdultOrEnrolledAt: now }).where(eq(t.users.id, profile.userId));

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
    const reasons = anomalies(v);
    if (reasons.length) await tx.insert(t.moderationFlags).values({ targetType: "profile", targetId: String(profile.id), reason: reasons.join("; ") });

    // Issue the verification link for THIS submission (D-014). This also sets the email type.
    const { userId, token } = await startEmailVerification(tx as unknown as Db, v.email, now, { profileId: profile.id });
    return { userId, profileId: profile.id, token, queued, flagged: reasons.length > 0 };
  });
}
