// "When Plan A didn't work" report (D-063): for one school and one goal, where the students who tried and got
// no offer went instead, whether they made it later, and whether they'd do it again. Built to be shared, so
// every figure passes the same rules as the rest of the site (5+ verified people, bands, rounded shares).
// When the school alone is too thin, it says so and shows similar schools, then all schools, labeled as such.
import { eq } from "drizzle-orm";
import * as t from "../db/schema";
import { type Cohort, type Person, type Rate, distOf, familyLabel, firstJob, loadCohort, orgTypeLabel, rateOf } from "./cohort";
import type { Db } from "./db";
import { K_MIN, type SafeDistribution } from "./privacy";
import { roleLadder, rollupLabel } from "./rollup";
import { schoolTier } from "./queries";
import { TIER_LABELS } from "./taxonomy";

export type ReportScope = "school" | "tier" | "all";
export type PlanBReport = {
  scope: ReportScope;
  scopeLabel: string; // who the numbers describe, mid-sentence: "University of Chicago students", "students at most selective schools"
  instead: SafeDistribution;
  later: Rate; // made it into the goal later anyway
  again: Rate; // of those who've checked in: would choose the same path again
  tried: Rate; // of everyone in scope who tried: got an offer
};

const latestAttempt = (p: Person, trackId: number) => [...p.facts.attempts].filter((a) => a.trackId === trackId).sort((a, b) => b.cycle - a.cycle)[0];

/** Where someone went instead, at the level of a field ("Corporate finance and strategy"), not a single job title. */
function insteadKey(p: Person, trackId: number) {
  const a = latestAttempt(p, trackId);
  const pos = a && a.next !== null ? p.facts.positions[a.next] : firstJob(p);
  if (!pos) return null;
  const ladder = roleLadder(pos.family, pos.orgType);
  if (!ladder.length) return { key: `${familyLabel(pos.family)} · ${orgTypeLabel(pos.orgType)}`, up: [] };
  return { key: rollupLabel(ladder[0], false), up: ladder.slice(1) };
}

function build(cohort: Cohort, people: Person[], trackId: number, targetFamily: string | null) {
  const tried = people.filter((p) => latestAttempt(p, trackId));
  const missed = tried.filter((p) => latestAttempt(p, trackId)!.outcome === "no_offer");
  return {
    instead: distOf(missed, (p) => [insteadKey(p, trackId)]),
    later: rateOf(missed, (p) => {
      const a = latestAttempt(p, trackId)!;
      return Boolean(targetFamily) && p.facts.positions.some((x) => x.family === targetFamily && x.start > a.cycle);
    }),
    again: rateOf(
      missed.filter((p) => p.facts.checkins.length),
      (p) => [...p.facts.checkins].sort((a, b) => (a.month < b.month ? 1 : -1))[0].again === "yes",
    ),
    tried: rateOf(tried, (p) => ["offer_accepted", "offer_declined"].includes(latestAttempt(p, trackId)!.outcome)),
    missedVerified: missed.filter((p) => p.verified).length,
  };
}

/**
 * The report for a school (or for everyone when schoolId is null). Falls back to the school's tier and then
 * to all schools when fewer than five verified people from the school tried and missed.
 */
export function planBReport(cohort: Cohort, trackId: number, school: { id: number; name: string; tier: number | null } | null): PlanBReport & { unlocked: boolean } {
  const track = cohort.tracks.get(trackId);
  const target = track?.targetFamily ?? null;
  const scopes: { scope: ReportScope; label: string; people: Person[] }[] = [];
  if (school) scopes.push({ scope: "school", label: `${school.name} students`, people: cohort.people.filter((p) => p.schoolId === school.id) });
  if (school?.tier && school.tier >= 1 && school.tier <= 4) scopes.push({ scope: "tier", label: `students at ${TIER_LABELS[school.tier]?.toLowerCase().replace(/ schools$/, "") ?? "similar"} schools`, people: cohort.people.filter((p) => p.schoolTier === school.tier) });
  scopes.push({ scope: "all", label: "students at all schools", people: cohort.people });
  for (const s of scopes) {
    const r = build(cohort, s.people, trackId, target);
    if (r.missedVerified >= K_MIN && r.instead.status === "ok") {
      const { missedVerified: _m, ...rest } = r;
      return { scope: s.scope, scopeLabel: s.label, unlocked: s.scope === "school" || !school, ...rest };
    }
  }
  const last = scopes[scopes.length - 1];
  const { missedVerified: _m, ...rest } = build(cohort, last.people, trackId, target);
  return { scope: "all", scopeLabel: last.label, unlocked: false, ...rest };
}

/** Goals with a report for this school or nationally, most-tried first (for links and the sitemap). */
export function reportTracks(cohort: Cohort, schoolId: number | null): { id: number; slug: string; name: string }[] {
  const counts = new Map<number, number>();
  for (const p of cohort.people) {
    if (!p.verified || (schoolId !== null && p.schoolId !== schoolId)) continue;
    for (const a of p.facts.attempts) if (a.outcome === "no_offer") counts.set(a.trackId, (counts.get(a.trackId) ?? 0) + 1);
  }
  return [...counts]
    .sort((a, b) => b[1] - a[1])
    .map(([id]) => ({ id, ...cohort.tracks.get(id)! }))
    .filter((t) => t.slug)
    .map(({ id, slug, name }) => ({ id, slug, name }));
}

/** The rows a share card shows: the top groups, with the rest folded into "Other". Shares are already rounded. */
export function cardRows(dist: SafeDistribution, max = 5): { label: string; pct: number }[] {
  if (dist.status !== "ok") return [];
  const rows = dist.items.map((i) => ({ label: i.key, pct: i.pct }));
  if (dist.other) rows.push({ label: "Everything else", pct: dist.other.pct });
  if (rows.length <= max) return rows;
  const rest = rows.slice(max - 1).reduce((s, r) => s + r.pct, 0);
  return [...rows.slice(0, max - 1), { label: "Other", pct: rest }];
}

export type ReportView =
  | { status: "not_found" }
  | { status: "ok"; school: { id: number; name: string; slug: string } | null; track: { id: number; name: string; slug: string }; report: PlanBReport & { unlocked: boolean } };

/** Loads the report for /reports/[school]/[track]; school "all" means every school. */
export async function loadPlanBReport(db: Db, schoolSlug: string, trackSlug: string): Promise<ReportView> {
  const [track] = await db.select({ id: t.tracks.id, name: t.tracks.name, slug: t.tracks.slug }).from(t.tracks).where(eq(t.tracks.slug, trackSlug));
  if (!track) return { status: "not_found" };
  let school: { id: number; name: string; slug: string } | null = null;
  if (schoolSlug !== "all") {
    const [s] = await db.select({ id: t.schools.id, name: t.schools.name, slug: t.schools.slug }).from(t.schools).where(eq(t.schools.slug, schoolSlug));
    if (!s) return { status: "not_found" };
    school = s;
  }
  const cohort = await loadCohort(db);
  const tier = school ? await schoolTier(db, school.id) : null;
  return { status: "ok", school, track, report: planBReport(cohort, track.id, school ? { ...school, tier } : null) };
}
