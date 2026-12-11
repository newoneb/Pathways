// "People like you" (spec F5, §17.1-17.2). The pure core (similarity, peopleLikeYou) is unit-tested;
// runMatch loads candidates. This module may read raw profiles, but everything it returns passes
// through the n_eff and distinct-verified thresholds below before a page can show it.
import { and, eq, inArray } from "drizzle-orm";
import * as t from "../db/schema";
import type { Db } from "./db";
import { demoInNumbers } from "./settings";
import { roleNode } from "./nodes";
import { K_MIN, SUPPRESSED_MESSAGE, effectiveSampleSize, sharePct, bandCount, type CountBand } from "./privacy";
import { shrinkShares } from "./scoring";
import { gpaBandIndex } from "./taxonomy";
import { verificationWeight } from "./verify";

/** §17.1 default weights (w1..w5), kept in config. */
export const MATCH_WEIGHTS = { school: 0.25, major: 0.25, gpa: 0.2, interests: 0.2, year: 0.1 };
export const MATCH_K = 50;
export const SHRINK_ALPHA = 10;

export type MatchQuery = { schoolTier: number | null; majorCip2: string; gpaBand: string; interests: string[]; gradYear: number };
export type Candidate = {
  profileId: number;
  schoolTier: number | null;
  majorCip2: string;
  gpaBand: string | null; // null: GPA not known (D-052), scores 0 on the GPA term
  interests: string[];
  gradYear: number;
  weight: number; // verification weight: 1 or 0.25
  outcome?: string; // attempt outcome for the target track
  destination?: string; // role-level node where they went
};

export function jaccard(a: string[], b: string[]): number {
  const A = new Set(a);
  const B = new Set(b);
  if (A.size === 0 && B.size === 0) return 0; // ARCHITECTURE.md §6
  let inter = 0;
  for (const x of A) if (B.has(x)) inter++;
  return inter / (A.size + B.size - inter);
}

/**
 * §17.1
 * sim(q,p) = w1·[tier(q)=tier(p)] + w2·[major(q)=major(p)] + w3·(1 − |gpa_idx(q) − gpa_idx(p)|/4)
 *          + w4·Jaccard(interests) + w5·exp(−|grad_year(q) − grad_year(p)|/4)
 */
export function similarity(q: MatchQuery, p: Candidate, w = MATCH_WEIGHTS): number {
  const tier = q.schoolTier !== null && q.schoolTier === p.schoolTier ? 1 : 0;
  const major = q.majorCip2 === p.majorCip2 ? 1 : 0;
  const gq = gpaBandIndex(q.gpaBand);
  const gp = p.gpaBand ? gpaBandIndex(p.gpaBand) : -1;
  const gpa = gq < 0 || gp < 0 ? 0 : 1 - Math.abs(gq - gp) / 4;
  return (
    w.school * tier +
    w.major * major +
    w.gpa * gpa +
    w.interests * jaccard(q.interests, p.interests) +
    w.year * Math.exp(-Math.abs(q.gradYear - p.gradYear) / 4)
  );
}

export type Estimate = { key: string; pct: number; lo: number; hi: number };
export type MatchResult =
  | { status: "suppressed"; message: string; nEff: number }
  | { status: "ok"; nEff: number; basis: CountBand; outcomes: Estimate[]; destinations: Estimate[] };

const toEstimates = (shrunk: { key: string; mean: number; lo: number; hi: number }[]): Estimate[] =>
  shrunk
    .map((s) => ({ key: s.key, pct: sharePct(s.mean), lo: sharePct(s.lo), hi: sharePct(s.hi), mean: s.mean }))
    .sort((a, b) => b.mean - a.mean || a.key.localeCompare(b.key))
    .map(({ key, pct, lo, hi }) => ({ key, pct, lo, hi }));

/**
 * Top K by similarity (ties: lower profile id first, so results are deterministic), weights
 * w_i = sim_i × verification_weight_i, n_eff = (Σw)²/Σw². Suppressed when n_eff < 5 or when fewer
 * than 5 distinct verified profiles carry weight (C3). Shares shrink toward the priors (§17.2).
 */
export function peopleLikeYou(
  query: MatchQuery,
  candidates: Candidate[],
  priors: { outcomes: Record<string, number>; destinations: Record<string, number> },
  opts = { k: MATCH_K, alpha: SHRINK_ALPHA },
): MatchResult {
  const scored = candidates
    .map((c) => ({ c, sim: similarity(query, c) }))
    .sort((a, b) => b.sim - a.sim || a.c.profileId - b.c.profileId)
    .slice(0, opts.k);
  const weights = scored.map(({ c, sim }) => sim * c.weight);
  const nEff = effectiveSampleSize(weights);
  const verifiedCarrying = scored.filter(({ c, sim }) => sim > 0 && c.weight === 1).length;
  if (nEff < K_MIN || verifiedCarrying < K_MIN) return { status: "suppressed", message: SUPPRESSED_MESSAGE, nEff };

  const outcomeCounts: Record<string, number> = {};
  const destCounts: Record<string, number> = {};
  scored.forEach(({ c }, i) => {
    if (c.outcome) outcomeCounts[c.outcome] = (outcomeCounts[c.outcome] ?? 0) + weights[i];
    if (c.destination) destCounts[c.destination] = (destCounts[c.destination] ?? 0) + weights[i];
  });
  const outcomes = Object.keys(priors.outcomes).length || Object.keys(outcomeCounts).length ? toEstimates(shrinkShares(outcomeCounts, priors.outcomes, opts.alpha)) : [];
  const destinations = toEstimates(shrinkShares(destCounts, priors.destinations, opts.alpha))
    // Destinations nobody similar actually reached stay out of the list; they only shape the prior.
    .filter((d) => (destCounts[d.key] ?? 0) > 0);
  return { status: "ok", nEff: Math.round(nEff * 10) / 10, basis: bandCount(verifiedCarrying), outcomes, destinations };
}

/** Loads candidates and priors from the database, then runs peopleLikeYou. */
export async function runMatch(db: Db, query: MatchQuery & { trackId?: number | null }): Promise<MatchResult> {
  const synthetic = await demoInNumbers(db); // made-up people only while the numbers include them (D-074)
  const rows = await db
    .select({
      profileId: t.profiles.id,
      gradYear: t.profiles.gradYear,
      majorCip2: t.profiles.majorCip2,
      gpaBand: t.profiles.gpaBand,
      interests: t.profiles.interests,
      verifiedAt: t.profiles.verifiedAt,
      emailType: t.users.emailType,
      tier: t.schools.tierCluster,
    })
    .from(t.profiles)
    .innerJoin(t.users, eq(t.users.id, t.profiles.userId))
    .leftJoin(t.schools, eq(t.schools.id, t.profiles.schoolId))
    .where(synthetic ? undefined : eq(t.profiles.isSynthetic, false));
  if (rows.length === 0) return { status: "suppressed", message: SUPPRESSED_MESSAGE, nEff: 0 };

  const flagged = new Set(
    (await db.select({ id: t.moderationFlags.targetId }).from(t.moderationFlags).where(and(eq(t.moderationFlags.targetType, "profile"), eq(t.moderationFlags.status, "open")))).map((r) => Number(r.id)),
  );
  const ids = rows.filter((r) => !flagged.has(r.profileId)).map((r) => r.profileId);
  const positions = ids.length
    ? await db
        .select({ id: t.positions.id, profileId: t.positions.profileId, startYear: t.positions.startYear, family: t.roles.family, orgType: t.orgs.type })
        .from(t.positions)
        .innerJoin(t.roles, eq(t.roles.id, t.positions.roleId))
        .innerJoin(t.orgs, eq(t.orgs.id, t.positions.orgId))
        .where(inArray(t.positions.profileId, ids))
    : [];
  const attempts = query.trackId && ids.length
    ? await db
        .select({ profileId: t.attempts.profileId, cycleYear: t.attempts.cycleYear, outcome: t.attempts.outcome, nextPositionId: t.attempts.nextPositionId })
        .from(t.attempts)
        .where(and(eq(t.attempts.trackId, query.trackId), inArray(t.attempts.profileId, ids)))
    : [];

  const posById = new Map(positions.map((p) => [p.id, p]));
  const posByProfile = new Map<number, typeof positions>();
  for (const p of positions) {
    if (!posByProfile.has(p.profileId)) posByProfile.set(p.profileId, []);
    posByProfile.get(p.profileId)!.push(p);
  }
  const latestAttempt = new Map<number, (typeof attempts)[number]>();
  for (const a of attempts) {
    const prev = latestAttempt.get(a.profileId);
    if (!prev || a.cycleYear > prev.cycleYear) latestAttempt.set(a.profileId, a);
  }

  const candidates: Candidate[] = [];
  for (const r of rows) {
    if (flagged.has(r.profileId)) continue;
    const firstJob = (posByProfile.get(r.profileId) ?? [])
      .filter((p) => p.startYear >= r.gradYear)
      .sort((a, b) => a.startYear - b.startYear || a.id - b.id)[0];
    const attempt = latestAttempt.get(r.profileId);
    if (query.trackId && !attempt) continue; // with a target, compare against people who tried for it
    const next = attempt?.nextPositionId ? posById.get(attempt.nextPositionId) : undefined;
    const destPos = next ?? firstJob;
    candidates.push({
      profileId: r.profileId,
      schoolTier: r.tier ?? 0,
      majorCip2: r.majorCip2,
      gpaBand: r.gpaBand,
      interests: r.interests ?? [],
      gradYear: r.gradYear,
      weight: verificationWeight({ verifiedAt: r.verifiedAt, emailType: r.emailType }),
      outcome: attempt?.outcome,
      destination: destPos ? roleNode(destPos.family, destPos.orgType) : undefined,
    });
  }

  // Priors: the track-wide (or population-wide) weighted shares (§17.2).
  const outcomesPrior: Record<string, number> = {};
  const destPrior: Record<string, number> = {};
  for (const c of candidates) {
    if (c.outcome) outcomesPrior[c.outcome] = (outcomesPrior[c.outcome] ?? 0) + c.weight;
    if (c.destination) destPrior[c.destination] = (destPrior[c.destination] ?? 0) + c.weight;
  }
  return peopleLikeYou({ ...query, schoolTier: query.schoolTier ?? 0 }, candidates, { outcomes: outcomesPrior, destinations: destPrior });
}
