// Campus Recruiting Census (brief §7): a school's (or one class's) recruiting outcomes, all aggregated.
import {
  type Cohort, type Person, type Rate, bandRangeOf, distOf, firstJob, orgTypeLabel, rateOf, reliability, roleKeyUp, employerKeyUp,
} from "./cohort";
import { drillInto, exploreMoves } from "./breakdown";
import { filterPeople, firstJobMoves, movesAfterNoOffer, NO_FILTER, type PeopleFilter } from "./explore";
import { K_MIN, type SafeDistribution } from "./privacy";
import { COMP_BANDS } from "./taxonomy";

export const MILESTONES = [25, 50, 100, 250, 500, 1000, 2500];
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

/** Tracks a person aimed for, by name. */
const aims = (cohort: Cohort, p: Person) =>
  [...new Set([...p.facts.attempts.map((a) => a.trackId), ...p.facts.intents.map((i) => i.trackId), ...p.facts.apps.map((a) => a.trackId).filter((x): x is number => x !== null)])]
    .map((id) => cohort.tracks.get(id)?.name);

/** opts.filter narrows to people like the reader (major, GPA; D-076); opts.field opens one first-job field. */
export function campusReport(cohort: Cohort, schoolId: number, classYear: number | null = null, now = new Date(), opts: { filter?: PeopleFilter; field?: string | null } = {}) {
  return groupReport(cohort, cohort.people.filter((p) => p.schoolId === schoolId), classYear, now, opts);
}

/** The same report for any group of people: a school, or a club's members (D-058). */
export function groupReport(cohort: Cohort, everyone: Person[], classYear: number | null = null, now = new Date(), opts: { filter?: PeopleFilter; field?: string | null } = {}) {
  const all = filterPeople(everyone, opts.filter ?? NO_FILTER);
  const people = classYear ? all.filter((p) => p.gradYear === classYear) : all;
  const rel = reliability(people);
  const verified = people.filter((p) => p.verified).length;

  // Tracks with enough verified people who tried, for per-track outcomes.
  const trackCounts = new Map<number, number>();
  for (const p of people) if (p.verified) for (const a of new Set(p.facts.attempts.map((x) => x.trackId))) trackCounts.set(a, (trackCounts.get(a) ?? 0) + 1);
  const topTracks = [...trackCounts].filter(([, n]) => n >= K_MIN).sort((a, b) => b[1] - a[1]).slice(0, 6).map(([id]) => id);
  const latest = (p: Person, trackId: number) => [...p.facts.attempts].filter((a) => a.trackId === trackId).sort((a, b) => b.cycle - a.cycle)[0];
  const byTrack = topTracks.map((trackId) => {
    const tried = people.filter((p) => latest(p, trackId));
    const noOffer = tried.filter((p) => latest(p, trackId)?.outcome === "no_offer");
    return {
      trackId,
      track: cohort.tracks.get(trackId)?.name ?? "Track",
      slug: cohort.tracks.get(trackId)?.slug ?? "",
      offerRate: rateOf(tried, (p) => ["offer_accepted", "offer_declined"].includes(latest(p, trackId)!.outcome)) as Rate,
      instead: distOf(noOffer, (p) => {
        const a = latest(p, trackId)!;
        const pos = a.next !== null ? p.facts.positions[a.next] : firstJob(p);
        return [pos ? roleKeyUp(pos) : null];
      }),
      // Where the rest went, by field with employers and roles inside, and who got back to the goal (D-076).
      insteadFields: exploreMoves(cohort, movesAfterNoOffer(people, trackId), { goalFamily: cohort.tracks.get(trackId)?.targetFamily ?? null }),
    };
  });

  // Original ambition vs where people are now.
  const ambitions = [...new Set(people.flatMap((p) => p.facts.intents.filter((i) => i.kind === "original").map((i) => i.trackId)))]
    .map((trackId) => {
      const set = people.filter((p) => p.facts.intents.some((i) => i.kind === "original" && i.trackId === trackId));
      const target = cohort.tracks.get(trackId)?.targetFamily;
      return { track: cohort.tracks.get(trackId)?.name ?? "", rate: rateOf(set, (p) => Boolean(target && p.facts.positions.some((x) => x.family === target))) };
    })
    .filter((a) => a.rate.status === "ok");

  // Trends: where each period's classes started, by industry.
  const periods = [
    [now.getFullYear() - 3, now.getFullYear() + 1],
    [now.getFullYear() - 7, now.getFullYear() - 4],
    [now.getFullYear() - 12, now.getFullYear() - 8],
  ] as const;
  const trends = classYear
    ? []
    : periods.map(([from, to]) => ({
        label: `Classes of ${from}–${Math.min(to, now.getFullYear())}`,
        dist: distOf(all.filter((p) => p.gradYear >= from && p.gradYear <= to), (p) => {
          const j = firstJob(p);
          return [j ? orgTypeLabel(j.orgType) : null];
        }),
      }));

  const viaInvites = all.filter((p) => p.referral?.startsWith("school:")).filter((p) => p.verified).length;
  const nextMilestone = MILESTONES.find((m) => m > verified) ?? null;
  const prevMilestone = [...MILESTONES].reverse().find((m) => m <= verified) ?? 0;

  const firstMoves = firstJobMoves(people);
  const firstJobs = exploreMoves(cohort, firstMoves);
  return {
    people: people.length,
    reliability: rel,
    pursued: distOf(people, (p) => aims(cohort, p)) as SafeDistribution,
    byTrack,
    employers: distOf(people, (p) => {
      const j = firstJob(p);
      return [j ? employerKeyUp(cohort, j.orgId, j.orgType) : null];
    }),
    firstRoles: distOf(people, (p) => {
      const j = firstJob(p);
      return [j ? roleKeyUp(j) : null];
    }),
    firstJobs, // field → employers → roles, with how each went (D-076)
    firstJobsDrill: drillInto(cohort, firstMoves, firstJobs, opts.field),
    ambitions,
    timeline: distOf(people, (p) => p.facts.apps.map((a) => (a.month ? MONTHS[Number(a.month.slice(5, 7)) - 1] : null))),
    pay: bandRangeOf(people, (p) => firstJob(p)?.comp, COMP_BANDS),
    trends,
    participation: {
      verified, // used only for the progress bar and milestone, shown as a band in text
      viaInvites: viaInvites >= K_MIN ? viaInvites : null,
      nextMilestone,
      progress: nextMilestone ? Math.round(((verified - prevMilestone) / (nextMilestone - prevMilestone)) * 100) : 100,
      classes: [...new Set(all.filter((p) => p.verified).map((p) => p.gradYear))]
        .filter((y) => all.filter((p) => p.verified && p.gradYear === y).length >= K_MIN)
        .sort((a, b) => b - a),
    },
    demo: cohort.demo,
  };
}
export type CampusReport = ReturnType<typeof campusReport>;
