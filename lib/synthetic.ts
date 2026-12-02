// 300 synthetic profiles for development and tests (spec §19 Phase 3). Deterministic (seeded),
// flagged is_synthetic, and excluded from production aggregates (lib/env.ts includeSynthetic).
// The mix is made up to exercise every page; it is not data about real people.
import { eq, inArray, sql } from "drizzle-orm";
import * as t from "../db/schema";
import type { Db } from "./db";
import { GPA_BANDS, INTERESTS } from "./taxonomy";

function mulberry32(seed: number) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let r = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    r = (r + Math.imul(r ^ (r >>> 7), 61 | r)) ^ r;
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

type Pick = [role: string, org: string, weight: number];
type TrackPlan = {
  track: string;
  count: number;
  majors: [string, number][];
  interests: string[];
  offerRate: number;
  offer: { role: string; orgs: string[]; groups: string[] }; // orgs assigned round-robin so each has 15+
  afterOffer: Pick[];
  noOffer: Pick[];
  afterNoOffer: Pick[];
  stayYears: number;
};

const PLANS: TrackPlan[] = [
  {
    track: "investment-banking", count: 105, majors: [["45", 0.45], ["52", 0.35], ["27", 0.2]], interests: ["deals", "markets", "investing", "strategy"], offerRate: 0.52,
    offer: { role: "investment-banking-analyst", orgs: ["evercore", "goldman-sachs", "lazard"], groups: ["m-and-a", "restructuring", "technology"] },
    afterOffer: [["private-equity-associate", "blackstone", 0.14], ["private-equity-associate", "kkr", 0.12], ["private-equity-associate", "pe-unlisted", 0.12], ["hedge-fund-analyst", "citadel", 0.08], ["corporate-development-associate", "company-unlisted", 0.16], ["investment-banking-associate", "same", 0.2], ["mba-student", "mba-program", 0.1], ["growth-equity-associate", "general-atlantic", 0.08]],
    noOffer: [["transaction-advisory-associate", "deloitte", 0.14], ["transaction-advisory-associate", "pwc", 0.1], ["transaction-advisory-associate", "ey", 0.1], ["fpa-analyst", "company-unlisted", 0.16], ["valuation-analyst", "houlihan-lokey", 0.1], ["investment-banking-analyst", "houlihan-lokey", 0.1], ["commercial-banking-analyst", "jpmorgan", 0.12], ["credit-analyst", "bank-unlisted", 0.1], ["software-engineer", "company-unlisted", 0.08]],
    afterNoOffer: [["private-equity-associate", "pe-unlisted", 0.3], ["corporate-development-associate", "company-unlisted", 0.3], ["investment-banking-associate", "houlihan-lokey", 0.2], ["mba-student", "mba-program", 0.2]],
    stayYears: 2,
  },
  {
    track: "management-consulting", count: 84, majors: [["45", 0.4], ["52", 0.3], ["14", 0.15], ["26", 0.15]], interests: ["strategy", "operations", "healthcare", "impact"], offerRate: 0.5,
    offer: { role: "consulting-business-analyst", orgs: ["mckinsey", "bcg"], groups: ["strategy", "operations", "healthcare"] },
    afterOffer: [["private-equity-associate", "bain-capital", 0.12], ["private-equity-associate", "pe-unlisted", 0.08], ["mba-student", "mba-program", 0.2], ["product-manager", "google", 0.08], ["product-manager", "meta", 0.07], ["strategy-and-operations", "stripe", 0.1], ["strategy-and-operations", "company-unlisted", 0.1], ["management-consultant", "same", 0.15], ["chief-of-staff", "startup-unlisted", 0.1]],
    noOffer: [["consulting-business-analyst", "deloitte", 0.2], ["consulting-business-analyst", "huron-consulting", 0.08], ["consulting-business-analyst", "guidehouse", 0.07], ["strategy-and-operations", "company-unlisted", 0.2], ["fpa-analyst", "company-unlisted", 0.1], ["transaction-advisory-associate", "ey", 0.1], ["policy-analyst", "gov-unlisted", 0.1], ["research-assistant", "nonprofit-unlisted", 0.15]],
    afterNoOffer: [["management-consultant", "mckinsey", 0.15], ["mba-student", "mba-program", 0.35], ["strategy-and-operations", "company-unlisted", 0.3], ["product-manager", "company-unlisted", 0.2]],
    stayYears: 2,
  },
  {
    track: "big-tech-swe", count: 66, majors: [["11", 0.7], ["27", 0.15], ["14", 0.15]], interests: ["technology", "engineering", "product", "data", "entrepreneurship"], offerRate: 0.55,
    offer: { role: "software-engineer", orgs: ["google", "meta"], groups: ["software-engineering"] },
    afterOffer: [["senior-software-engineer", "same", 0.4], ["product-manager", "same", 0.15], ["founder", "startup-unlisted", 0.15], ["software-engineer", "stripe", 0.1], ["software-engineer", "databricks", 0.1], ["software-engineer", "startup-unlisted", 0.1]],
    noOffer: [["software-engineer", "company-unlisted", 0.4], ["software-engineer", "startup-unlisted", 0.3], ["masters-student", "masters-program", 0.2], ["data-scientist", "company-unlisted", 0.1]],
    afterNoOffer: [["software-engineer", "google", 0.2], ["senior-software-engineer", "company-unlisted", 0.4], ["founder", "startup-unlisted", 0.2], ["product-manager", "company-unlisted", 0.2]],
    stayYears: 3,
  },
  {
    track: "med-school", count: 21, majors: [["26", 0.6], ["40", 0.25], ["42", 0.15]], interests: ["healthcare", "research", "impact"], offerRate: 0.6,
    offer: { role: "md-student", orgs: ["medical-school"], groups: [] },
    afterOffer: [["resident-physician", "hospital-unlisted", 1]],
    noOffer: [["research-assistant", "hospital-unlisted", 0.5], ["masters-student", "masters-program", 0.3], ["consulting-business-analyst", "trinity-life-sciences", 0.2]],
    afterNoOffer: [["md-student", "medical-school", 0.6], ["consulting-business-analyst", "clearview-healthcare-partners", 0.4]],
    stayYears: 4,
  },
  {
    track: "law-school", count: 24, majors: [["45", 0.4], ["54", 0.3], ["38", 0.3]], interests: ["law", "policy", "research"], offerRate: 0.7,
    offer: { role: "jd-student", orgs: ["law-school"], groups: [] },
    afterOffer: [["associate-attorney", "skadden", 0.3], ["associate-attorney", "kirkland-and-ellis", 0.3], ["associate-attorney", "law-firm-unlisted", 0.4]],
    noOffer: [["paralegal", "law-firm-unlisted", 0.6], ["policy-analyst", "gov-unlisted", 0.2], ["masters-student", "masters-program", 0.2]],
    afterNoOffer: [["jd-student", "law-school", 0.7], ["policy-analyst", "gov-unlisted", 0.3]],
    stayYears: 3,
  },
];

const SCHOOL_WEIGHTS: [string, number][] = [
  ["university-of-chicago", 0.18], ["university-of-pennsylvania", 0.1], ["harvard-university", 0.07], ["columbia-university", 0.07], ["new-york-university", 0.07],
  ["university-of-michigan", 0.08], ["georgetown-university", 0.06], ["cornell-university", 0.05], ["duke-university", 0.05], ["northwestern-university", 0.05],
  ["university-of-virginia", 0.05], ["university-of-texas-at-austin", 0.05], ["indiana-university-bloomington", 0.06], ["boston-college", 0.03], ["ohio-state-university", 0.03],
];

function weighted<T>(rng: () => number, items: [T, number][]): T {
  const total = items.reduce((s, [, w]) => s + w, 0);
  let r = rng() * total;
  for (const [item, w] of items) {
    if ((r -= w) <= 0) return item;
  }
  return items[items.length - 1][0];
}

// Career Decision Graph demo data (D-040): drawn from a separate random stream so the original
// synthetic profiles above stay byte-identical.
const ORIGINAL_SWITCH: Record<string, string> = { "investment-banking": "law-school", "management-consulting": "investment-banking", "big-tech-swe": "quant-trading", "med-school": "phd", "law-school": "investment-banking" };
const SEASON: Record<string, number[]> = { "investment-banking": [1, 2, 3, 4], "management-consulting": [8, 9, 10], "big-tech-swe": [8, 9, 10, 11], "med-school": [6, 7, 8], "law-school": [9, 10, 11] };
const CITY_WEIGHTS: [string, number][] = [["New York", 0.45], ["San Francisco", 0.15], ["Chicago", 0.15], ["Boston", 0.1], ["Washington, DC", 0.05], ["Los Angeles", 0.05], ["Houston", 0.05]];

export async function seedSynthetic(db: Db, opts: { seed?: number; nowYear?: number } = {}): Promise<number> {
  const rng = mulberry32(opts.seed ?? 42);
  const extra = mulberry32((opts.seed ?? 42) * 31 + 7);
  const cities = new Map((await db.select({ id: t.cities.id, name: t.cities.name }).from(t.cities)).map((c) => [c.name, c.id]));
  const pickCity = () => cities.get(weighted(extra, CITY_WEIGHTS)) ?? null;
  const pickN = <T>(items: readonly T[], k: number) => [...items].sort(() => extra() - 0.5).slice(0, k);
  const date = (y: number, m: number) => `${y}-${String(m).padStart(2, "0")}-${String(1 + Math.floor(extra() * 27)).padStart(2, "0")}`;
  const nowYear = opts.nowYear ?? 2026;
  const orgs = new Map((await db.select({ id: t.orgs.id, slug: t.orgs.slug }).from(t.orgs)).map((o) => [o.slug, o.id]));
  const roles = new Map((await db.select({ id: t.roles.id, slug: t.roles.slug }).from(t.roles)).map((r) => [r.slug, r.id]));
  const tracks = new Map((await db.select({ id: t.tracks.id, slug: t.tracks.slug }).from(t.tracks)).map((r) => [r.slug, r.id]));
  const schools = new Map((await db.select({ id: t.schools.id, slug: t.schools.slug, tier: t.schools.tierCluster }).from(t.schools)).map((s) => [s.slug, s]));
  const groupRows = await db.select({ id: t.orgGroups.id, orgId: t.orgGroups.orgId, slug: t.orgGroups.slug }).from(t.orgGroups);
  const groupOf = (orgId: number, slug: string) => groupRows.find((g) => g.orgId === orgId && g.slug === slug)?.id ?? null;
  const need = (m: Map<string, number>, k: string, what: string) => {
    const v = m.get(k);
    if (v === undefined) throw new Error(`synthetic: unknown ${what} "${k}" (seed the taxonomy first)`);
    return v;
  };

  // Remove earlier synthetic data so reseeding is idempotent.
  const old = await db.select({ userId: t.profiles.userId }).from(t.profiles).where(eq(t.profiles.isSynthetic, true));
  if (old.length) await db.delete(t.users).where(inArray(t.users.id, old.map((o) => o.userId)));

  let n = 0;
  for (const plan of PLANS) {
    const trackId = need(tracks, plan.track, "track");
    let roundRobin = 0;
    for (let i = 0; i < plan.count; i++, n++) {
      const school = schools.get(weighted(rng, SCHOOL_WEIGHTS));
      const tier = school?.tier ?? 3;
      const gpaIdx = Math.min(4, Math.max(0, Math.round(2.6 + (rng() - 0.5) * 3 - (tier - 1) * 0.4)));
      const gradYear = nowYear - 1 - Math.floor(rng() * 11); // 2015..2025
      const interests = plan.interests.filter(() => rng() < 0.6).slice(0, 3);
      const pOffer = Math.min(0.9, Math.max(0.1, plan.offerRate + (gpaIdx - 2) * 0.06 + (2 - tier) * 0.06));
      const r = rng();
      const outcome = r < pOffer ? "offer_accepted" : r < pOffer + 0.05 ? "offer_declined" : r < pOffer + 0.1 ? "withdrew" : "no_offer";

      const now = new Date(`${nowYear}-06-01T00:00:00Z`);
      const [user] = await db
        .insert(t.users)
        .values({ email: `synthetic-${String(n).padStart(3, "0")}@synthetic.example.edu`, emailType: "edu", verifiedAt: now, attested13PlusAt: now, attestedAdultOrEnrolledAt: now })
        .returning({ id: t.users.id });
      const [profile] = await db
        .insert(t.profiles)
        .values({
          userId: user.id, schoolId: school?.id ?? null, gradYear, degreeLevel: "bachelors", majorCip2: weighted(rng, plan.majors),
          gpaBand: GPA_BANDS[gpaIdx], interests: interests.filter((x) => (INTERESTS as readonly string[]).includes(x)), isSynthetic: true, verifiedAt: now,
        })
        .returning({ id: t.profiles.id });

      // First job.
      let first: { roleId: number; orgId: number; groupId: number | null };
      if (outcome === "offer_accepted") {
        const orgSlug = plan.offer.orgs[roundRobin % plan.offer.orgs.length];
        const orgId = need(orgs, orgSlug, "org");
        const groupSlug = plan.offer.groups.length ? plan.offer.groups[Math.floor(roundRobin / plan.offer.orgs.length) % plan.offer.groups.length] : null;
        roundRobin++;
        first = { roleId: need(roles, plan.offer.role, "role"), orgId, groupId: groupSlug ? groupOf(orgId, groupSlug) : null };
      } else {
        const [role, org] = weighted(rng, plan.noOffer.map((p) => [[p[0], p[1]] as [string, string], p[2]]));
        first = { roleId: need(roles, role, "role"), orgId: need(orgs, org, "org"), groupId: null };
      }
      const firstEnd = gradYear + plan.stayYears;
      const moves = firstEnd <= nowYear;
      const [firstPos] = await db
        .insert(t.positions)
        .values({ profileId: profile.id, orgId: first.orgId, orgGroupId: first.groupId, roleId: first.roleId, startYear: gradYear, endYear: moves ? firstEnd : null, satisfaction: 2 + Math.floor(rng() * 4), compBand: outcome === "offer_accepted" ? "100-150k" : "60-100k", hoursBand: outcome === "offer_accepted" ? "70-85" : "45-55", cityId: pickCity() })
        .returning({ id: t.positions.id });
      let latestPositionId = firstPos.id;
      if (moves) {
        const nextPlan = outcome === "offer_accepted" ? plan.afterOffer : plan.afterNoOffer;
        const [role, org] = weighted(rng, nextPlan.map((p) => [[p[0], p[1]] as [string, string], p[2]]));
        const orgId = org === "same" ? first.orgId : need(orgs, org, "org");
        const [nextPos] = await db.insert(t.positions).values({ profileId: profile.id, orgId, roleId: need(roles, role, "role"), startYear: firstEnd, satisfaction: 2 + Math.floor(rng() * 4), compBand: "150-200k", hoursBand: "55-70", cityId: extra() < 0.7 ? null : pickCity() }).returning({ id: t.positions.id });
        latestPositionId = nextPos.id;
      }
      const stage = outcome === "offer_accepted" || outcome === "offer_declined" ? "offer" : outcome === "withdrew" ? "interviewed" : weighted(rng, [["applied", 0.3], ["interviewed", 0.4], ["final_round", 0.3]] as [string, number][]);
      await db.insert(t.attempts).values({ profileId: profile.id, trackId, cycleYear: gradYear - 1, stageReached: stage as never, outcome: outcome as never, nextPositionId: firstPos.id });

      // ---- Decision-graph demo data (separate stream) ----
      const switched = extra() < 0.25 ? ORIGINAL_SWITCH[plan.track] : null;
      await db.insert(t.intentions).values({ profileId: profile.id, trackId: switched ? need(tracks, switched, "track") : trackId, kind: "original", asOfYear: gradYear - 4 });
      const cycle = gradYear - 1;
      const season = SEASON[plan.track] ?? [9, 10];
      const decided = `${cycle}-${String(season[season.length - 1]).padStart(2, "0")}`;
      const offerOrgs = plan.offer.orgs.map((o) => need(orgs, o, "org"));
      if (outcome === "offer_accepted") {
        await db.insert(t.offers).values({ profileId: profile.id, orgId: first.orgId, orgGroupId: first.groupId, roleId: first.roleId, trackId, cycleYear: cycle, compBand: "100-150k", decision: "accepted", reasons: pickN(["exit_opportunities", "brand", "learning", "people", "long_term_goal", "pay"], 2), decidedMonth: decided });
        if (extra() < 0.3) {
          const [, org] = weighted(extra, plan.noOffer.map((p) => [[p[0], p[1]] as [string, string], p[2]]));
          await db.insert(t.offers).values({ profileId: profile.id, orgId: need(orgs, org, "org"), trackId, cycleYear: cycle, compBand: "60-100k", decision: "declined", reasons: pickN(["exit_opportunities", "brand", "pay", "learning", "long_term_goal"], 2), decidedMonth: decided });
        }
      } else if (outcome === "offer_declined") {
        await db.insert(t.offers).values({ profileId: profile.id, orgId: offerOrgs[Math.floor(extra() * offerOrgs.length)], trackId, cycleYear: cycle, compBand: "100-150k", decision: "declined", reasons: pickN(["work_life", "people", "location", "long_term_goal", "team"], 2), decidedMonth: decided });
        await db.insert(t.offers).values({ profileId: profile.id, orgId: first.orgId, roleId: first.roleId, cycleYear: cycle, compBand: "60-100k", decision: "accepted", reasons: pickN(["work_life", "people", "location", "long_term_goal"], 2), decidedMonth: decided });
      } else if (extra() < 0.7) {
        await db.insert(t.offers).values({ profileId: profile.id, orgId: first.orgId, roleId: first.roleId, cycleYear: cycle, compBand: "60-100k", decision: "accepted", reasons: pickN(["only_offer", "timing", "learning", "location", "pay"], 2), decidedMonth: decided });
      }
      if (extra() < 0.75) {
        const good = outcome === "offer_accepted";
        const again = weighted(extra, (good ? [["yes", 0.6], ["unsure", 0.25], ["no", 0.15]] : [["yes", 0.45], ["unsure", 0.35], ["no", 0.2]]) as [string, number][]);
        const otherTracks = [...tracks.entries()].filter(([, id]) => id !== trackId);
        await db.insert(t.checkins).values({
          profileId: profile.id, positionId: latestPositionId, recordedMonth: `${nowYear}-0${1 + Math.floor(extra() * 5)}`, chooseAgain: again,
          expectations: Math.round((extra() - 0.5) * 3), compSatisfaction: 2 + Math.floor(extra() * 4), workLife: plan.track === "investment-banking" && good ? 1 + Math.floor(extra() * 3) : 2 + Math.floor(extra() * 4),
          growth: 2 + Math.floor(extra() * 4), leaveIntent: weighted(extra, [["staying", 0.35], ["open", 0.35], ["within_year", 0.2], ["leaving", 0.1]] as [string, number][]),
          altTrackId: again === "yes" || !otherTracks.length ? null : otherTracks[Math.floor(extra() * otherTracks.length)][1],
        });
      }
      if (gradYear >= nowYear - 3 && extra() < 0.6) {
        const pool = [...offerOrgs, ...plan.noOffer.map((p) => need(orgs, p[1], "org"))];
        const count = 6 + Math.floor(extra() * 20);
        for (let k = 0; k < count; k++) {
          const isFirst = k === 0;
          const orgId = isFirst ? first.orgId : pool[Math.floor(extra() * pool.length)];
          const m = season[Math.floor(extra() * season.length)];
          const r2 = extra();
          const finalStage = isFirst && (outcome === "offer_accepted" || stage === "offer") ? "accepted" : r2 < 0.45 ? "rejected" : r2 < 0.65 ? "applied" : r2 < 0.8 ? "first_round" : r2 < 0.9 ? "final_round" : "withdrawn";
          const path = ["applied", ...(finalStage === "rejected" && extra() < 0.4 ? ["first_round"] : []), ...(["first_round", "final_round"].includes(finalStage) ? ["first_round"] : []), ...(finalStage === "final_round" ? ["final_round"] : []), ...(finalStage === "accepted" ? ["first_round", "final_round", "offer"] : []), finalStage];
          const stages = [...new Set(path)];
          const [app] = await db.insert(t.applications).values({ userId: user.id, orgId, orgName: "demo", trackId, cycleYear: cycle, stage: finalStage as never, referral: extra() < 0.25, appliedOn: date(cycle, m), stageOn: date(cycle, Math.min(12, m + 1)) }).returning({ id: t.applications.id });
          for (let e = 0; e < stages.length; e++) await db.insert(t.applicationEvents).values({ applicationId: app.id, stage: stages[e] as never, occurredOn: date(cycle, Math.min(12, m + e)) });
          if (extra() < 0.35) await db.insert(t.conversations).values({ userId: user.id, orgId, applicationId: app.id, kind: "coffee_chat", occurredOn: date(cycle, Math.max(1, m - 1)), ledToReferral: extra() < 0.3 });
        }
      }
    }
  }
  // Demo tracker rows carry the real firm names (owner-only data; demo users aren't real people).
  await db.execute(sql`update applications a set org_name = o.name from orgs o where o.id = a.org_id and a.org_name = 'demo'`);
  return n;
}
