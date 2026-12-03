// Plan B Radar (brief §4): alternatives ranked from what actually happened to people like you, with
// observed numbers kept apart from AI-written explanations.
import {
  type Cohort, type Person, type Rate, aimedFor, distOf, familyLabel, filterCohort, medianOf, rateOf, roleKeyUp, employerKeyUp,
} from "./cohort";
import { K_MIN, type SafeDistribution } from "./privacy";

export type RadarQuery = { trackId: number; outcome: "no_offer" | "unsure" | "offer_declined" | "any"; gpaBand: string | null; schoolTier: number | null; interests: string[] };
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

export type Alternative = {
  trackId: number; name: string; slug: string; target: string | null;
  pivotRate: Rate; // of people like you who missed the goal, share who later got here
  interestOverlap: string[];
  offerRate: Rate; // of people with a similar GPA who tried this track
  employers: SafeDistribution;
  later: SafeDistribution; // where people in it went next (long-term exits)
  months: SafeDistribution; // when people applied
  yearsBeforeGrad: number | null; // typical recruiting cycle relative to graduation
  score: number;
};

export function radar(cohort: Cohort, q: RadarQuery) {
  const goal = cohort.tracks.get(q.trackId);
  // People like you: aimed for the same goal, similar grades and school group.
  const base = filterCohort(cohort, { trackId: q.trackId, gpaBand: q.gpaBand, gpaNear: true, schoolTier: q.schoolTier });
  const similar = base.filter((p) => p.verified).length >= K_MIN ? base : filterCohort(cohort, { trackId: q.trackId, gpaBand: q.gpaBand, gpaNear: true });
  const latest = (p: Person) => [...p.facts.attempts].filter((a) => a.trackId === q.trackId).sort((a, b) => b.cycle - a.cycle)[0];
  const missed = q.outcome === "any" ? similar : similar.filter((p) => (q.outcome === "offer_declined" ? latest(p)?.outcome === "offer_declined" : latest(p)?.outcome === "no_offer"));

  // Where people like you actually went instead (observed).
  const wentInstead = distOf(missed, (p) => {
    const a = latest(p);
    const pos = a && a.next !== null ? p.facts.positions[a.next] : p.facts.positions.find((x) => x.start >= p.gradYear);
    return [pos ? roleKeyUp(pos) : null];
  });

  const alternatives: Alternative[] = [];
  for (const [trackId, tr] of cohort.tracks) {
    if (trackId === q.trackId || !tr.targetFamily) continue;
    const reached = (p: Person) => p.facts.positions.some((x) => x.family === tr.targetFamily);
    const inIt = cohort.people.filter(reached);
    if (inIt.filter((p) => p.verified).length < K_MIN) continue;
    const pivotRate = rateOf(missed, reached);
    const interestCounts = new Map<string, number>();
    for (const p of inIt) for (const i of p.interests) interestCounts.set(i, (interestCounts.get(i) ?? 0) + 1);
    const common = [...interestCounts].filter(([, n]) => n >= Math.max(K_MIN, inIt.length * 0.2)).map(([i]) => i);
    const overlap = q.interests.filter((i) => common.includes(i));
    const tried = cohort.people.filter((p) => p.facts.attempts.some((a) => a.trackId === trackId) && (!q.gpaBand || (p.gpaBand !== null && Math.abs(gpaIndex(p.gpaBand) - gpaIndex(q.gpaBand)) <= 1)));
    const triedOutcome = (p: Person) => [...p.facts.attempts].filter((a) => a.trackId === trackId).sort((a, b) => b.cycle - a.cycle)[0]?.outcome;
    const positionIn = (p: Person) => p.facts.positions.findIndex((x) => x.family === tr.targetFamily);
    const yrs = medianOf(cohort.people.filter((p) => p.facts.attempts.some((a) => a.trackId === trackId)), (p) => {
      const a = p.facts.attempts.find((x) => x.trackId === trackId)!;
      return p.gradYear - a.cycle;
    });
    const pivotPct = pivotRate.status === "ok" ? pivotRate.pct : 0;
    alternatives.push({
      trackId, name: tr.name, slug: tr.slug, target: familyLabel(tr.targetFamily),
      pivotRate,
      interestOverlap: overlap,
      offerRate: rateOf(tried, (p) => ["offer_accepted", "offer_declined"].includes(triedOutcome(p) ?? "")),
      employers: distOf(inIt, (p) => {
        const x = p.facts.positions[positionIn(p)];
        return [x ? employerKeyUp(cohort, x.orgId, x.orgType) : null];
      }),
      later: distOf(inIt, (p) => {
        const i = positionIn(p);
        const next = p.facts.positions.slice(i + 1).find((x) => x.family !== tr.targetFamily);
        return [next ? roleKeyUp(next) : null];
      }),
      months: distOf(cohort.people, (p) => p.facts.apps.filter((a) => a.trackId === trackId).map((a) => (a.month ? MONTHS[Number(a.month.slice(5, 7)) - 1] : null))),
      yearsBeforeGrad: yrs.status === "ok" ? yrs.value : null,
      score: pivotPct / 100 * 0.65 + (q.interests.length ? overlap.length / q.interests.length : 0) * 0.35,
    });
  }
  alternatives.sort((a, b) => b.score - a.score || a.name.localeCompare(b.name));
  const top = alternatives.filter((a) => a.score > 0).slice(0, 4);
  return { goal: goal?.name ?? "your goal", similar: similar.length, missed: missed.length, wentInstead, alternatives: top.length ? top : alternatives.slice(0, 3), demo: cohort.demo };
}

const ORDER = ["<3.0", "3.0-3.39", "3.4-3.69", "3.7-3.89", "3.9+"];
const gpaIndex = (b: string) => ORDER.indexOf(b);
export { aimedFor };
