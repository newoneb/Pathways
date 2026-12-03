// Offer and career comparison (brief §2): what tended to happen after each option, side by side.
// Options are employers, roles or whole industries; numbers come from the anonymous cohort snapshot.
import { inArray } from "drizzle-orm";
import * as t from "../db/schema";
import {
  type Cohort, type FactPosition, type Person, distOf, employerKeyUp, familyLabel, medianBandOf, medianOf, orgTypeLabel, rateOf, reliability, roleKeyUp,
  type BandStat, type NumStat, type Rate, type Reliability, yearsToPromotion,
} from "./cohort";
import type { Db } from "./db";
import { SMALL_ORG_MIN, type SafeDistribution } from "./privacy";
import { COMP_BANDS, HOURS_BANDS, OFFER_REASON_LABELS, ORG_TYPES, ORG_TYPE_PLURALS, type OfferReason, type OrgType } from "./taxonomy";

export type OptionKey = string; // org:<slug> | role:<slug> | type:<org type>
export type ResolvedOption = { key: OptionKey; label: string; sub: string; kind: "org" | "role" | "type"; orgId?: number; orgType?: string; family?: string; rolledUpFrom?: string };

export const MAX_OPTIONS = 4;

export function parseOptions(raw: string | undefined | null): OptionKey[] {
  return [...new Set((raw ?? "").split(",").map((s) => s.trim()).filter((s) => /^(org|role):[a-z0-9-]{1,80}$/.test(s) || new RegExp(`^type:(${ORG_TYPES.join("|")})$`).test(s)))].slice(0, MAX_OPTIONS);
}

export async function resolveOptions(db: Db, cohort: Cohort, keys: OptionKey[]): Promise<ResolvedOption[]> {
  const orgSlugs = keys.filter((k) => k.startsWith("org:")).map((k) => k.slice(4));
  const roleSlugs = keys.filter((k) => k.startsWith("role:")).map((k) => k.slice(5));
  const orgs = orgSlugs.length ? await db.select({ id: t.orgs.id, slug: t.orgs.slug, name: t.orgs.name, type: t.orgs.type }).from(t.orgs).where(inArray(t.orgs.slug, orgSlugs)) : [];
  const roles = roleSlugs.length ? await db.select({ slug: t.roles.slug, name: t.roles.name, family: t.roles.family }).from(t.roles).where(inArray(t.roles.slug, roleSlugs)) : [];
  const out: ResolvedOption[] = [];
  for (const key of keys) {
    const [kind, value] = [key.slice(0, key.indexOf(":")), key.slice(key.indexOf(":") + 1)];
    if (kind === "org") {
      const o = orgs.find((x) => x.slug === value);
      if (!o) continue;
      // §14.5: a firm with fewer than 15 verified people is compared as its whole industry.
      if ((cohort.orgPeople.get(o.id) ?? 0) < SMALL_ORG_MIN) out.push({ key, kind: "type", label: ORG_TYPE_PLURALS[o.type as OrgType], sub: `Standing in for ${o.name}, which has too few paths to show alone`, orgType: o.type, rolledUpFrom: o.name });
      else out.push({ key, kind: "org", label: o.name, sub: orgTypeLabel(o.type), orgId: o.id, orgType: o.type });
    } else if (kind === "role") {
      const r = roles.find((x) => x.slug === value);
      if (r) out.push({ key, kind: "role", label: r.name, sub: "Any employer", family: r.family });
    } else if (kind === "type") {
      out.push({ key, kind: "type", label: ORG_TYPE_PLURALS[value as OrgType] ?? orgTypeLabel(value), sub: "Whole industry", orgType: value });
    }
  }
  return out;
}

const fits = (o: ResolvedOption) => (x: FactPosition) =>
  o.kind === "org" ? x.orgId === o.orgId : o.kind === "role" ? x.family === o.family : x.orgType === o.orgType;

export type OptionStats = {
  option: ResolvedOption;
  reliability: Reliability;
  exits: SafeDistribution;
  exitEmployers: SafeDistribution;
  yearsBeforeMoving: NumStat;
  switchedIndustry: Rate;
  payStart: BandStat;
  payThreeYears: BandStat;
  hours: BandStat;
  promotionYears: NumStat;
  satisfaction: NumStat;
  chooseAgain: Rate;
  movedCity: Rate;
  reachedGoal: Rate | null;
  acceptRate: Rate;
  acceptReasons: SafeDistribution;
  declineReasons: SafeDistribution;
};

export function compareOptions(cohort: Cohort, options: ResolvedOption[], goal: { name: string; targetFamily: string | null } | null): OptionStats[] {
  return options.map((option) => {
    const match = fits(option);
    // Each person enters at their first position matching the option; "after" means positions that start later.
    const entries: { p: Person; i: number }[] = [];
    for (const p of cohort.people) {
      const i = p.facts.positions.findIndex(match);
      if (i >= 0) entries.push({ p, i });
    }
    const people = entries.map((e) => e.p);
    const at = new Map(entries.map((e) => [e.p, e.i]));
    const pos = (p: Person) => p.facts.positions[at.get(p)!];
    const next = (p: Person) => p.facts.positions.slice(at.get(p)! + 1).find((x) => !match(x));
    const movedOn = people.filter((p) => next(p));
    const heldAt = (p: Person, years: number) => {
      const start = pos(p).start + years;
      return [...p.facts.positions].filter((x) => x.start <= start && (x.end === null || x.end >= start)).sort((a, b) => b.start - a.start)[0];
    };
    const withCities = movedOn.filter((p) => pos(p).cityId && next(p)!.cityId);
    const checkinHere = (p: Person) => [...p.facts.checkins].reverse().find((c) => c.position === at.get(p));
    const offerFits = (o: Person["facts"]["offers"][number]) =>
      option.kind === "org" ? o.orgId === option.orgId : option.kind === "role" ? o.family === option.family : o.orgType === option.orgType;
    const offered = cohort.people.filter((p) => p.facts.offers.some(offerFits));
    const reasonKeys = (decision: string[]) => (p: Person) => p.facts.offers.filter((o) => offerFits(o) && decision.includes(o.decision)).flatMap((o) => o.reasons.map((r) => OFFER_REASON_LABELS[r as OfferReason] ?? null));
    return {
      option,
      reliability: reliability(people),
      exits: distOf(movedOn, (p) => [roleKeyUp(next(p)!)]),
      exitEmployers: distOf(movedOn, (p) => [employerKeyUp(cohort, next(p)!.orgId, next(p)!.orgType)]),
      yearsBeforeMoving: medianOf(movedOn, (p) => next(p)!.start - pos(p).start),
      switchedIndustry: rateOf(movedOn, (p) => next(p)!.orgType !== pos(p).orgType),
      payStart: medianBandOf(people, (p) => pos(p).comp, COMP_BANDS),
      payThreeYears: medianBandOf(people.filter((p) => pos(p).start + 3 <= new Date().getFullYear()), (p) => heldAt(p, 3)?.comp, COMP_BANDS),
      hours: medianBandOf(people, (p) => pos(p).hours, HOURS_BANDS),
      promotionYears: medianOf(people, (p) => yearsToPromotion(p, pos(p).orgId)),
      satisfaction: medianOf(people, (p) => pos(p).sat),
      chooseAgain: rateOf(people.filter((p) => checkinHere(p)), (p) => checkinHere(p)!.again === "yes"),
      movedCity: rateOf(withCities, (p) => pos(p).cityId !== next(p)!.cityId),
      reachedGoal: goal?.targetFamily ? rateOf(people, (p) => p.facts.positions.slice(at.get(p)! + 1).some((x) => x.family === goal.targetFamily)) : null,
      acceptRate: rateOf(offered, (p) => p.facts.offers.some((o) => offerFits(o) && o.decision === "accepted")),
      acceptReasons: distOf(offered, reasonKeys(["accepted"])),
      declineReasons: distOf(offered, reasonKeys(["declined", "reneged"])),
    };
  });
}

/** Comparison URL: stable order as chosen, so a saved link reproduces the same page. */
export function compareHref(keys: OptionKey[], goalSlug: string | null): string {
  const p = new URLSearchParams();
  if (keys.length) p.set("c", keys.join(","));
  if (goalSlug) p.set("goal", goalSlug);
  return `/compare?${p.toString()}`;
}

export const optionTitle = (opts: ResolvedOption[]) => opts.map((o) => o.label).join(" vs ");
export { familyLabel };
