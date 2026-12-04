// Career Twins (brief §1): a cohort of people who started where you are, and what happened to them.
// Criteria are explicit and adjustable; every number comes from the anonymous snapshot through lib/privacy.
import {
  type Cohort, type Criteria, type Person, aimedFor, distOf, orgTypeLabel, familyLabel, filterCohort, firstJob, medianComp, medianOf,
  observable, positionAt, rateOf, reliability, roleKey, roleKeyUp, employerKeyUp,
} from "./cohort";
import { CIP2, GPA_LABELS, OUTCOME_LABELS, TIER_LABELS, type GpaBand, type Outcome } from "./taxonomy";

export type TwinsQuery = {
  schoolId: number | null;
  schoolName: string | null;
  schoolTier: number | null;
  major: string | null;
  gpa: string | null;
  trackId: number | null;
  firstType: string | null;
  // How strictly to match each dimension.
  schoolMode: "exact" | "tier" | "any";
  gpaMode: "exact" | "near" | "any";
  useMajor: boolean;
  useTrack: boolean;
  useFirst: boolean;
};

export function criteriaOf(q: TwinsQuery): Criteria {
  return {
    schoolId: q.schoolMode === "exact" ? q.schoolId : null,
    schoolTier: q.schoolMode === "tier" ? q.schoolTier : null,
    majorCip2: q.useMajor ? q.major : null,
    gpaBand: q.gpaMode === "any" ? null : q.gpa,
    gpaNear: q.gpaMode === "near",
    trackId: q.useTrack ? q.trackId : null,
    firstOrgType: q.useFirst ? q.firstType : null,
  };
}

export function describe(q: TwinsQuery, cohort: Cohort): string[] {
  const out: string[] = [];
  if (q.schoolMode === "exact" && q.schoolName) out.push(`studied at ${q.schoolName}`);
  if (q.schoolMode === "tier" && q.schoolTier) out.push(`went to a ${TIER_LABELS[q.schoolTier]?.toLowerCase() ?? "similar"} school`);
  if (q.useMajor && q.major) out.push(`majored in ${CIP2[q.major] ?? "the same field"}`);
  if (q.gpaMode !== "any" && q.gpa) out.push(q.gpaMode === "near" ? `had a GPA within one band of ${GPA_LABELS[q.gpa as GpaBand] ?? q.gpa}` : `had a ${GPA_LABELS[q.gpa as GpaBand] ?? q.gpa} GPA`);
  if (q.useTrack && q.trackId) out.push(`aimed for ${cohort.tracks.get(q.trackId)?.name ?? "the same goal"}`);
  if (q.useFirst && q.firstType) out.push(`started out at ${orgTypeLabel(q.firstType).toLowerCase()}`);
  return out;
}

/** Ways to widen a cohort that is too small, each only offered if it actually reaches the minimum. */
export function relaxations(q: TwinsQuery, cohort: Cohort): { label: string; query: TwinsQuery }[] {
  const options: { label: string; query: TwinsQuery }[] = [];
  if (q.schoolMode === "exact") options.push({ label: "Any school in the same tier", query: { ...q, schoolMode: "tier" } });
  if (q.schoolMode !== "any") options.push({ label: "Any school", query: { ...q, schoolMode: "any" } });
  if (q.gpaMode === "exact") options.push({ label: "GPA within one band", query: { ...q, gpaMode: "near" } });
  if (q.gpaMode !== "any") options.push({ label: "Any GPA", query: { ...q, gpaMode: "any" } });
  if (q.useMajor) options.push({ label: "Any major", query: { ...q, useMajor: false } });
  if (q.useFirst) options.push({ label: "Any first employer", query: { ...q, useFirst: false } });
  if (q.useTrack) options.push({ label: "Any goal", query: { ...q, useTrack: false } });
  return options.filter((o) => reliability(filterCohort(cohort, criteriaOf(o.query))).status === "ok");
}

const OUTCOME_TEXT = (o: string) => OUTCOME_LABELS[o as Outcome] ?? o;

export function twinsReport(cohort: Cohort, q: TwinsQuery, now = new Date()) {
  const people = filterCohort(cohort, criteriaOf(q));
  const rel = reliability(people);
  const role = (yearsOut: number) => (p: Person) => {
    const pos = positionAt(p, yearsOut);
    return [pos ? roleKeyUp(pos) : null];
  };
  const employer = (yearsOut: number) => (p: Person) => {
    const pos = positionAt(p, yearsOut);
    return [pos ? employerKeyUp(cohort, pos.orgId, pos.orgType) : null];
  };
  const horizons = [1, 3, 5].map((y) => {
    const seen = observable(people, y, now);
    return { years: y, roles: distOf(seen, role(y)), employers: distOf(seen, employer(y)), pay: medianComp(seen, (p) => positionAt(p, y)?.comp) };
  });

  // Ambition vs outcome: for a chosen goal, who tried, how it went, and where they are now.
  const track = q.trackId ? cohort.tracks.get(q.trackId) ?? null : null;
  let ambition = null;
  if (track && q.trackId) {
    const tid = q.trackId;
    // Widen to everyone who aimed for the goal among the other criteria, so the goal isn't double-filtered.
    const base = filterCohort(cohort, { ...criteriaOf({ ...q, useTrack: false }) });
    const aimed = base.filter((p) => aimedFor(p, tid));
    const tried = aimed.filter((p) => p.facts.attempts.some((a) => a.trackId === tid));
    const outcomeOf = (p: Person) => [...p.facts.attempts].filter((a) => a.trackId === tid).sort((a, b) => b.cycle - a.cycle)[0]?.outcome;
    const reachedTarget = (p: Person) => Boolean(track.targetFamily && p.facts.positions.some((x) => x.family === track.targetFamily));
    const original = aimed.filter((p) => p.facts.intents.some((i) => i.trackId === tid && i.kind === "original"));
    ambition = {
      track: track.name,
      targetFamily: track.targetFamily ? familyLabel(track.targetFamily) : null,
      reached: rateOf(aimed, reachedTarget),
      outcomes: distOf(tried, (p) => [OUTCOME_TEXT(outcomeOf(p) ?? "")]),
      offerRate: rateOf(tried, (p) => ["offer_accepted", "offer_declined"].includes(outcomeOf(p) ?? "")),
      // Successful and unsuccessful paths: how far people got, and what came next.
      stagesOfNoOffer: distOf(tried.filter((p) => outcomeOf(p) === "no_offer"), (p) => [{ applied: "Applied, no interview", interviewed: "Interviewed", final_round: "Reached the final round", offer: "Offer" }[[...p.facts.attempts].filter((a) => a.trackId === tid).sort((a, b) => b.cycle - a.cycle)[0]?.stage ?? ""] ?? null]),
      afterNoOffer: distOf(tried.filter((p) => outcomeOf(p) === "no_offer"), (p) => {
        const a = [...p.facts.attempts].filter((x) => x.trackId === tid).sort((x, y) => y.cycle - x.cycle)[0];
        const pos = a?.next !== null && a?.next !== undefined ? p.facts.positions[a.next] : firstJob(p);
        return [pos ? roleKeyUp(pos) : null];
      }),
      // Original ambition vs where they are now (people who told us what they first aimed for).
      originalNow: distOf(original, (p) => {
        const now5 = p.facts.positions[p.facts.positions.length - 1];
        if (!now5) return [null];
        return [reachedTarget(p) ? `Made it to ${familyLabel(track.targetFamily!)}` : `Changed course, now ${roleKey(now5)}`];
      }),
      referralEdge: referralEdge(tried, tid),
    };
  }

  // Common trajectories: first job → five years out.
  const trajectories = distOf(observable(people, 5, now), (p) => {
    const a = positionAt(p, 1) ?? firstJob(p);
    const b = positionAt(p, 5);
    if (!a || !b) return [null];
    return [a.family === b.family && a.orgType === b.orgType ? `Stayed: ${roleKey(a)}` : `${familyLabel(a.family)} → ${roleKey(b)}`];
  });

  const latestCheckin = (p: Person) => p.facts.checkins[p.facts.checkins.length - 1];
  const satisfaction = {
    again: distOf(people, (p) => [latestCheckin(p) ? { yes: "Would choose the same path again", unsure: "Not sure", no: "Would choose differently" }[latestCheckin(p)!.again] : null]),
    jobScore: medianOf(people, (p) => p.facts.positions[p.facts.positions.length - 1]?.sat ?? null),
    regretTo: distOf(people.filter((p) => latestCheckin(p)?.altTrackId), (p) => [cohort.tracks.get(latestCheckin(p)!.altTrackId!)?.name]),
  };

  const limitations = [
    "People choose to contribute, so the cohort isn't a random sample of everyone with your background.",
    "Recent graduates can't have five-year outcomes yet, so the later horizons rest on older classes.",
    rel.status === "ok" && rel.verifiedPct < 100 ? `${100 - rel.verifiedPct}% of these records aren't verified yet; they count at a quarter weight.` : null,
    rel.status === "ok" && rel.founderPct > 0 ? `${rel.founderPct}% were entered by the Aheadways team with the person's consent.` : null,
  ].filter((x): x is string => Boolean(x));

  return { people: people.length, reliability: rel, matched: describe(q, cohort), horizons, ambition, trajectories, satisfaction, limitations, demo: cohort.demo };
}

/** Offer rate with and without a referral, from tracker data, when both groups are big enough. */
function referralEdge(tried: Person[], trackId: number) {
  const apps = tried.flatMap((p) => p.facts.apps.filter((a) => a.trackId === trackId).map((a) => ({ p, a })));
  const withRef = tried.filter((p) => p.facts.apps.some((a) => a.trackId === trackId && a.referral));
  const without = tried.filter((p) => p.facts.apps.some((a) => a.trackId === trackId) && !p.facts.apps.some((a) => a.trackId === trackId && a.referral));
  if (!apps.length) return null;
  const gotOffer = (p: Person) => p.facts.apps.some((a) => a.trackId === trackId && a.reached.includes("offer"));
  const a = rateOf(withRef, gotOffer);
  const b = rateOf(without, gotOffer);
  return a.status === "ok" && b.status === "ok" ? { withReferral: a, without: b } : null;
}

export type TwinsReport = ReturnType<typeof twinsReport>;

/** Parses /twins search params into a query (unknown values fall back to safe defaults). */
export function parseTwins(sp: Record<string, string | string[] | undefined>, school: { id: number; name: string; tier: number | null } | null): TwinsQuery {
  const one = (k: string) => (Array.isArray(sp[k]) ? sp[k]![0] : sp[k]) ?? "";
  const num = (k: string) => (/^\d+$/.test(one(k)) ? Number(one(k)) : null);
  const mode = <T extends string>(k: string, allowed: readonly T[], dflt: T) => (allowed.includes(one(k) as T) ? (one(k) as T) : dflt);
  return {
    schoolId: school?.id ?? null,
    schoolName: school?.name ?? null,
    schoolTier: school?.tier ?? null,
    major: /^\d{2}$/.test(one("major")) ? one("major") : null,
    gpa: one("gpa") || null,
    trackId: num("track"),
    firstType: one("first") || null,
    schoolMode: mode("sm", ["exact", "tier", "any"] as const, school ? "tier" : "any"),
    gpaMode: mode("gm", ["exact", "near", "any"] as const, "near"),
    useMajor: one("um") !== "0",
    useTrack: one("ut") !== "0",
    useFirst: one("uf") === "1",
  };
}

/** The canonical, shareable URL for a query. */
export function twinsHref(q: TwinsQuery): string {
  const p = new URLSearchParams();
  if (q.schoolId) p.set("school", String(q.schoolId));
  if (q.major) p.set("major", q.major);
  if (q.gpa) p.set("gpa", q.gpa);
  if (q.trackId) p.set("track", String(q.trackId));
  if (q.firstType) p.set("first", q.firstType);
  p.set("sm", q.schoolMode);
  p.set("gm", q.gpaMode);
  if (!q.useMajor) p.set("um", "0");
  if (!q.useTrack) p.set("ut", "0");
  if (q.useFirst) p.set("uf", "1");
  return `/twins?${p.toString()}`;
}
