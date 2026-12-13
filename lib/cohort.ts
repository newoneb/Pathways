// The cohort engine (D-040). recompute() writes an anonymous snapshot (cohort_facts): one row per counted
// profile, no user id, email or profile id, years and months only. Every personal-cohort feature (Career
// Twins, offer comparison, campus census, Plan B Radar, satisfaction index, benchmarks) reads only this
// snapshot and turns counts into display cells through lib/privacy.ts. So public numbers change only after
// a recompute, small orgs roll up to their type, and nothing below K_MIN verified people is ever shown.
import { brotliCompressSync, brotliDecompressSync, constants as zlib } from "node:zlib";
import { desc, eq, inArray, isNotNull } from "drizzle-orm";
import * as t from "../db/schema";
import type { Db } from "./db";
import { K_MIN, SMALL_ORG_MIN, SUPPRESSED_MESSAGE, bandCount, cellWeight, safeDistribution, sharePct, type CountBand, type DistInput, type SafeDistribution } from "./privacy";
import { betaQuantile } from "./scoring";
import { employerLadder, roleLadder, rollupLabel } from "./rollup";
import { COMP_BANDS, HOURS_BANDS, ORG_TYPE_LABELS, gpaBandIndex, titleCase, type OrgType } from "./taxonomy";
import { verificationWeight, type EmailType } from "./verify";

// ---------- Snapshot shape ----------
export type FactPosition = {
  family: string; orgType: string; orgId: number; groupId: number | null; start: number; end: number | null;
  seniority: number; comp: string | null; hours: string | null; sat: number | null; cityId: number | null;
};
export type FactAttempt = { trackId: number; cycle: number; stage: string; outcome: string; next: number | null }; // next = index into positions
export type FactOffer = { orgId: number; orgType: string; trackId: number | null; cycle: number; decision: string; reasons: string[]; comp: string | null; family: string | null };
export type FactIntent = { trackId: number; kind: string; year: number };
export type FactCheckin = { month: string; again: string; expectations: number | null; comp: number | null; workLife: number | null; growth: number | null; leave: string | null; altTrackId: number | null; position: number | null };
export type FactApp = { trackId: number | null; orgId: number | null; orgType: string | null; cycle: number; month: string | null; referral: boolean; reached: string[]; final: string; conversations: number };
export type Facts = { positions: FactPosition[]; attempts: FactAttempt[]; offers: FactOffer[]; intents: FactIntent[]; checkins: FactCheckin[]; apps: FactApp[]; conversations: number };

export type CohortRow = {
  schoolId: number | null; schoolTier: number | null; gradYear: number; degreeLevel: string; majorCip2: string; gpaBand: string | null;
  interests: string[]; verified: boolean; provenance: string; referral: string | null; clubIds: number[]; facts: Facts;
};

/** Verified for counting: a verified .edu/work email, or a founder-entered / evidence-verified record (D-043). */
export function countsAsVerified(p: { verifiedAt: Date | null; emailType: EmailType; provenance: string }): boolean {
  return p.provenance !== "self_reported" || verificationWeight({ verifiedAt: p.verifiedAt, emailType: p.emailType }) === 1;
}

const STAGE_ORDER = ["interested", "networking", "applied", "online_test", "first_round", "final_round", "offer", "accepted", "declined", "rejected", "withdrawn"];
const month = (d: string | null) => (d ? d.slice(0, 7) : null);

type ProfileRow = typeof t.profiles.$inferSelect;
type PositionRow = typeof t.positions.$inferSelect;
/** Rows recompute has already read, so the snapshot doesn't read them a second time (D-075). */
export type CohortPreload = {
  profiles: Pick<ProfileRow, "id" | "schoolId" | "gradYear" | "degreeLevel" | "majorCip2" | "gpaBand" | "interests" | "provenance" | "referral">[];
  positions: {
    id: number; profileId: number; orgId: number; groupId: number | null; start: number; end: number | null; comp: PositionRow["compBand"]; hours: PositionRow["hoursBand"];
    sat: PositionRow["satisfaction"]; cityId: number | null; family: string; seniority: number; orgType: (typeof t.orgs.$inferSelect)["type"];
  }[];
  attempts: Pick<typeof t.attempts.$inferSelect, "profileId" | "trackId" | "cycleYear" | "stageReached" | "outcome" | "nextPositionId">[];
};

/** Builds snapshot rows for the given counted profiles. Called by recompute only. */
export async function buildCohortRows(db: Db, counted: { id: number; userId: string; verified: boolean }[], pre?: CohortPreload): Promise<CohortRow[]> {
  if (counted.length === 0) return [];
  const ids = counted.map((c) => c.id);
  const byId = new Map(counted.map((c) => [c.id, c]));
  const chunked = async <T>(fn: (part: number[]) => Promise<T[]>): Promise<T[]> => {
    const out: T[] = [];
    for (let i = 0; i < ids.length; i += 1000) out.push(...(await fn(ids.slice(i, i + 1000))));
    return out;
  };
  const profiles = pre?.profiles ?? await chunked((part) =>
    db.select({ id: t.profiles.id, schoolId: t.profiles.schoolId, gradYear: t.profiles.gradYear, degreeLevel: t.profiles.degreeLevel, majorCip2: t.profiles.majorCip2, gpaBand: t.profiles.gpaBand, interests: t.profiles.interests, provenance: t.profiles.provenance, referral: t.profiles.referral })
      .from(t.profiles).where(inArray(t.profiles.id, part)),
  );
  const tiers = new Map((await db.select({ id: t.schools.id, tier: t.schools.tierCluster }).from(t.schools).where(inArray(t.schools.id, [...new Set(profiles.map((p) => p.schoolId).filter((x): x is number => x !== null))].concat([-1])))).map((s) => [s.id, s.tier]));
  const positions = pre?.positions ?? await chunked((part) =>
    db.select({ id: t.positions.id, profileId: t.positions.profileId, orgId: t.positions.orgId, groupId: t.positions.orgGroupId, start: t.positions.startYear, end: t.positions.endYear, comp: t.positions.compBand, hours: t.positions.hoursBand, sat: t.positions.satisfaction, cityId: t.positions.cityId, family: t.roles.family, seniority: t.roles.seniorityLevel, orgType: t.orgs.type })
      .from(t.positions).innerJoin(t.roles, eq(t.roles.id, t.positions.roleId)).innerJoin(t.orgs, eq(t.orgs.id, t.positions.orgId)).where(inArray(t.positions.profileId, part)),
  );
  const attempts = pre?.attempts ?? await chunked((part) => db.select().from(t.attempts).where(inArray(t.attempts.profileId, part)));
  const offers = await chunked((part) =>
    db.select({ profileId: t.offers.profileId, orgId: t.offers.orgId, orgType: t.orgs.type, trackId: t.offers.trackId, cycle: t.offers.cycleYear, decision: t.offers.decision, reasons: t.offers.reasons, comp: t.offers.compBand, family: t.roles.family })
      .from(t.offers).innerJoin(t.orgs, eq(t.orgs.id, t.offers.orgId)).leftJoin(t.roles, eq(t.roles.id, t.offers.roleId)).where(inArray(t.offers.profileId, part)),
  );
  const intents = await chunked((part) => db.select().from(t.intentions).where(inArray(t.intentions.profileId, part)));
  const checkins = await chunked((part) => db.select().from(t.checkins).where(inArray(t.checkins.profileId, part)));

  // Tracker data belongs to users; it joins the cohort through that user's counted profile.
  const userIds = [...new Set(counted.map((c) => c.userId))];
  const profileOfUser = new Map<string, number>();
  for (const c of counted) if (!profileOfUser.has(c.userId) || c.id > profileOfUser.get(c.userId)!) profileOfUser.set(c.userId, c.id);
  // In slices, so no single query carries tens of thousands of ids (Postgres allows 65,535 parameters; D-074).
  const sliced = async <K, T>(keys: K[], size: number, fn: (part: K[]) => Promise<T[]>): Promise<T[]> => {
    const out: T[] = [];
    for (let i = 0; i < keys.length; i += size) out.push(...(await fn(keys.slice(i, i + size))));
    return out;
  };
  const apps = await sliced(userIds, 1000, (part) =>
    db.select({ id: t.applications.id, userId: t.applications.userId, trackId: t.applications.trackId, orgId: t.applications.orgId, orgType: t.orgs.type, cycle: t.applications.cycleYear, stage: t.applications.stage, referral: t.applications.referral, appliedOn: t.applications.appliedOn })
      .from(t.applications).leftJoin(t.orgs, eq(t.orgs.id, t.applications.orgId)).where(inArray(t.applications.userId, part)),
  );
  const appIds = apps.map((a) => a.id);
  const events = await sliced(appIds, 5000, (part) => db.select({ applicationId: t.applicationEvents.applicationId, stage: t.applicationEvents.stage, on: t.applicationEvents.occurredOn }).from(t.applicationEvents).where(inArray(t.applicationEvents.applicationId, part)));
  const convs = await sliced(userIds, 1000, (part) => db.select({ userId: t.conversations.userId, applicationId: t.conversations.applicationId }).from(t.conversations).where(inArray(t.conversations.userId, part)));
  const memberships = await sliced(userIds, 1000, (part) => db.select({ userId: t.clubMembers.userId, clubId: t.clubMembers.clubId }).from(t.clubMembers).where(inArray(t.clubMembers.userId, part)));

  const group = <T, K>(rows: T[], key: (r: T) => K) => {
    const m = new Map<K, T[]>();
    for (const r of rows) (m.get(key(r)) ?? m.set(key(r), []).get(key(r))!).push(r);
    return m;
  };
  const posBy = group(positions, (p) => p.profileId);
  const attBy = group(attempts, (a) => a.profileId);
  const offBy = group(offers, (o) => o.profileId);
  const intBy = group(intents, (i) => i.profileId);
  const ckBy = group(checkins, (c) => c.profileId);
  const appsBy = group(apps, (a) => profileOfUser.get(a.userId) ?? -1);
  const evBy = group(events, (e) => e.applicationId);
  const convByApp = group(convs.filter((c) => c.applicationId !== null), (c) => c.applicationId!);
  const convByUser = group(convs, (c) => c.userId);
  const clubsByUser = group(memberships, (m) => m.userId);

  return profiles.map((p) => {
    const own = (posBy.get(p.id) ?? []).sort((a, b) => a.start - b.start || a.id - b.id);
    const index = new Map(own.map((x, i) => [x.id, i]));
    const c = byId.get(p.id)!;
    const facts: Facts = {
      positions: own.map((x) => ({ family: x.family, orgType: x.orgType, orgId: x.orgId, groupId: x.groupId, start: x.start, end: x.end, seniority: x.seniority, comp: x.comp, hours: x.hours, sat: x.sat, cityId: x.cityId })),
      attempts: (attBy.get(p.id) ?? []).map((a) => ({ trackId: a.trackId, cycle: a.cycleYear, stage: a.stageReached, outcome: a.outcome, next: a.nextPositionId !== null ? (index.get(a.nextPositionId) ?? null) : null })),
      offers: (offBy.get(p.id) ?? []).map((o) => ({ orgId: o.orgId, orgType: o.orgType, trackId: o.trackId, cycle: o.cycle, decision: o.decision, reasons: o.reasons ?? [], comp: o.comp, family: o.family })),
      intents: (intBy.get(p.id) ?? []).map((i) => ({ trackId: i.trackId, kind: i.kind, year: i.asOfYear })),
      checkins: (ckBy.get(p.id) ?? []).sort((a, b) => a.recordedMonth.localeCompare(b.recordedMonth)).map((k) => ({ month: k.recordedMonth, again: k.chooseAgain, expectations: k.expectations, comp: k.compSatisfaction, workLife: k.workLife, growth: k.growth, leave: k.leaveIntent, altTrackId: k.altTrackId, position: k.positionId !== null ? (index.get(k.positionId) ?? null) : null })),
      apps: (appsBy.get(p.id) ?? []).map((a) => {
        const ev = evBy.get(a.id) ?? [];
        const reached = [...new Set([...ev.map((e) => e.stage), a.stage])].sort((x, y) => STAGE_ORDER.indexOf(x) - STAGE_ORDER.indexOf(y));
        const firstApplied = ev.filter((e) => e.stage === "applied").map((e) => e.on).sort()[0] ?? a.appliedOn;
        return { trackId: a.trackId, orgId: a.orgId, orgType: a.orgType, cycle: a.cycle, month: month(firstApplied), referral: a.referral, reached, final: a.stage, conversations: (convByApp.get(a.id) ?? []).length };
      }),
      conversations: (convByUser.get(c.userId) ?? []).length,
    };
    return {
      schoolId: p.schoolId, schoolTier: p.schoolId !== null ? (tiers.get(p.schoolId) ?? null) : null, gradYear: p.gradYear, degreeLevel: p.degreeLevel, majorCip2: p.majorCip2, gpaBand: p.gpaBand,
      interests: p.interests ?? [], verified: c.verified, provenance: p.provenance, referral: p.referral,
      clubIds: (clubsByUser.get(c.userId) ?? []).map((m) => m.clubId), facts,
    };
  });
}

// ---------- The stored snapshot (D-075): one compressed blob instead of one row per person ----------
/** Brotli at quality 7, in base64: 14.5 MB of JSON becomes 0.86 MB for 9,600 people, in about 0.2 seconds. */
export function encodeCohort(rows: CohortRow[]): string {
  const json = Buffer.from(JSON.stringify(rows));
  return brotliCompressSync(json, { params: { [zlib.BROTLI_PARAM_QUALITY]: 7, [zlib.BROTLI_PARAM_SIZE_HINT]: json.length } }).toString("base64");
}
export function decodeCohort(data: string): CohortRow[] {
  return JSON.parse(brotliDecompressSync(Buffer.from(data, "base64")).toString("utf8")) as CohortRow[];
}

/**
 * Pages worth listing in the sitemap, worked out when the snapshot is written so the sitemap never has to
 * load the whole cohort: school × graduating class, and school × goal where people tried and got no offer,
 * each with five or more verified people. Keys are "schoolId|year" and "schoolId|trackId".
 */
export type CohortPages = { classes: string[]; reports: string[] };
export function cohortPages(rows: Pick<CohortRow, "verified" | "schoolId" | "gradYear" | "facts">[]): CohortPages {
  const classes = new Map<string, number>();
  const missed = new Map<string, number>();
  for (const p of rows) {
    if (!p.verified || p.schoolId === null) continue;
    classes.set(`${p.schoolId}|${p.gradYear}`, (classes.get(`${p.schoolId}|${p.gradYear}`) ?? 0) + 1);
    for (const tid of new Set(p.facts.attempts.filter((a) => a.outcome === "no_offer").map((a) => a.trackId))) missed.set(`${p.schoolId}|${tid}`, (missed.get(`${p.schoolId}|${tid}`) ?? 0) + 1);
  }
  const atLeast5 = (m: Map<string, number>) => [...m].filter(([, n]) => n >= 5).map(([k]) => k);
  return { classes: atLeast5(classes), reports: atLeast5(missed) };
}

export async function writeCohortSnapshot(db: Pick<Db, "delete" | "insert">, rows: CohortRow[], runId: number) {
  await db.delete(t.cohortSnapshots);
  await db.insert(t.cohortSnapshots).values({ runId, people: rows.length, data: encodeCohort(rows), pages: cohortPages(rows) });
  await db.delete(t.cohortFacts); // the old one-row-per-person copy; read only until the first snapshot exists
}

/** The latest snapshot's rows, or the old cohort_facts rows on a database no new recompute has run on yet. */
export async function readCohortSnapshot(db: Pick<Db, "select">): Promise<CohortRow[]> {
  const [snap] = await db.select({ data: t.cohortSnapshots.data }).from(t.cohortSnapshots).orderBy(desc(t.cohortSnapshots.runId)).limit(1);
  if (snap) return decodeCohort(snap.data);
  const rows = await db.select().from(t.cohortFacts);
  return rows.map(({ id: _id, ...r }) => ({ ...r, facts: r.facts as unknown as Facts, interests: r.interests ?? [], clubIds: r.clubIds ?? [] }));
}

/** The sitemap's page keys without loading the cohort (null before the first snapshot). */
export async function snapshotPages(db: Pick<Db, "select">): Promise<CohortPages | null> {
  const [snap] = await db.select({ pages: t.cohortSnapshots.pages }).from(t.cohortSnapshots).orderBy(desc(t.cohortSnapshots.runId)).limit(1);
  return snap?.pages ?? null;
}

// ---------- Loading (cached per recompute run) ----------
export type Person = CohortRow & { w: number };
export type Cohort = {
  people: Person[];
  orgs: Map<number, { name: string; slug: string; type: string }>;
  orgPeople: Map<number, number>; // verified people per org, for the §14.5 roll-up
  tracks: Map<number, { name: string; slug: string; targetFamily: string | null }>;
  schools: Map<number, { name: string; slug: string }>;
  runId: number;
  demo: boolean; // true when synthetic demo profiles are included (never on Netlify)
};
// One snapshot per database connection, replaced whenever a newer recompute has finished.
const holder = globalThis as unknown as { __exitsCohort?: WeakMap<object, { key: string; cohort: Cohort }> };
const cache = (holder.__exitsCohort ??= new WeakMap());

export async function loadCohort(db: Db): Promise<Cohort> {
  // Keyed on the last FINISHED run, so a recompute in progress never pins a stale snapshot.
  const [run] = await db.select({ id: t.recomputeRuns.id, finishedAt: t.recomputeRuns.finishedAt }).from(t.recomputeRuns).where(isNotNull(t.recomputeRuns.finishedAt)).orderBy(desc(t.recomputeRuns.id)).limit(1);
  const runId = run?.id ?? 0;
  const key = `${runId}:${run?.finishedAt?.getTime() ?? 0}`;
  const hit = cache.get(db);
  if (hit && hit.key === key) return hit.cohort;
  const rows = await readCohortSnapshot(db);
  const people: Person[] = rows.map((r) => ({ ...r, interests: r.interests ?? [], w: r.verified ? 1 : 0.25 }));
  const orgIds = new Set<number>();
  const orgPeople = new Map<number, number>();
  for (const p of people) {
    const seen = new Set<number>();
    for (const x of p.facts.positions) seen.add(x.orgId);
    for (const x of p.facts.offers) seen.add(x.orgId);
    for (const x of p.facts.apps) if (x.orgId) seen.add(x.orgId);
    for (const id of seen) {
      orgIds.add(id);
      if (p.verified && p.facts.positions.some((x) => x.orgId === id)) orgPeople.set(id, (orgPeople.get(id) ?? 0) + 1);
    }
  }
  const orgs = new Map(
    (orgIds.size ? await db.select({ id: t.orgs.id, name: t.orgs.name, slug: t.orgs.slug, type: t.orgs.type }).from(t.orgs).where(inArray(t.orgs.id, [...orgIds])) : []).map((o) => [o.id, o]),
  );
  const tracks = new Map((await db.select().from(t.tracks)).map((x) => [x.id, { name: x.name, slug: x.slug, targetFamily: x.targetFamily }]));
  const schoolIds = [...new Set(people.map((p) => p.schoolId).filter((x): x is number => x !== null))];
  const schools = new Map((schoolIds.length ? await db.select({ id: t.schools.id, name: t.schools.name, slug: t.schools.slug }).from(t.schools).where(inArray(t.schools.id, schoolIds)) : []).map((s) => [s.id, s]));
  // Demo data is in the snapshot exactly when the recompute that built it included it (D-074).
  const { demoInNumbers } = await import("./settings");
  const cohort: Cohort = { people, orgs, orgPeople, tracks, schools, runId, demo: await demoInNumbers(db) };
  cache.set(db, { key, cohort });
  return cohort;
}

// ---------- Criteria ----------
export type Criteria = {
  schoolId?: number | null;
  schoolTier?: number | null;
  majorCip2?: string | null;
  gpaBand?: string | null;
  gpaNear?: boolean; // within one band
  trackId?: number | null; // ambition: tried for it, or said they aimed for it
  firstOrgType?: string | null; // their first job after school was at this kind of employer
  orgId?: number | null; // worked here at some point
  gradFrom?: number | null;
  gradTo?: number | null;
};

export function aimedFor(p: Person, trackId: number): boolean {
  return p.facts.attempts.some((a) => a.trackId === trackId) || p.facts.intents.some((i) => i.trackId === trackId) || p.facts.apps.some((a) => a.trackId === trackId);
}
export function firstJob(p: Person): FactPosition | undefined {
  return p.facts.positions.find((x) => x.start >= p.gradYear) ?? undefined;
}

export function matches(p: Person, c: Criteria): boolean {
  if (c.schoolId && p.schoolId !== c.schoolId) return false;
  if (c.schoolTier && p.schoolTier !== c.schoolTier) return false;
  if (c.majorCip2 && p.majorCip2 !== c.majorCip2) return false;
  if (c.gpaBand) {
    if (!p.gpaBand) return false; // GPA not known: never counted as matching a GPA (D-052)
    const d = Math.abs(gpaBandIndex(p.gpaBand) - gpaBandIndex(c.gpaBand));
    if (c.gpaNear ? d > 1 : d !== 0) return false;
  }
  if (c.trackId && !aimedFor(p, c.trackId)) return false;
  if (c.firstOrgType && firstJob(p)?.orgType !== c.firstOrgType) return false;
  if (c.orgId && !p.facts.positions.some((x) => x.orgId === c.orgId)) return false;
  if (c.gradFrom && p.gradYear < c.gradFrom) return false;
  if (c.gradTo && p.gradYear > c.gradTo) return false;
  return true;
}
export const filterCohort = (cohort: Cohort, c: Criteria) => cohort.people.filter((p) => matches(p, c));

// ---------- Privacy-safe summaries ----------
export type Reliability = {
  status: "ok" | "suppressed";
  band: CountBand | null; // verified people, banded
  verifiedPct: number; // share of the cohort with verified records (rounded to 5%)
  founderPct: number; // share entered by the founders with consent
  level: "low" | "moderate" | "good" | null;
};
export function reliability(people: Person[]): Reliability {
  const v = people.filter((p) => p.verified).length;
  if (v < K_MIN) return { status: "suppressed", band: null, verifiedPct: 0, founderPct: 0, level: null };
  return {
    status: "ok",
    band: bandCount(v),
    verifiedPct: sharePct(v / people.length),
    founderPct: sharePct(people.filter((p) => p.provenance === "founder_entered").length / people.length),
    level: v >= 50 ? "good" : v >= 20 ? "moderate" : "low",
  };
}

/** A breakdown key, optionally with the broader groups it can be counted in when too rare to show alone (D-062). */
export type DistKey = string | { key: string; up: string[] } | null | undefined;

/** Counts one key per person (a person adds once per distinct key) and returns a safe distribution. */
export function distOf(people: Person[], keysOf: (p: Person) => DistKey[]): SafeDistribution {
  const acc = new Map<string, { n: number; v: number }>();
  const ladders = new Map<string, string[]>();
  let multi = false;
  let peopleN = 0;
  let peopleV = 0;
  for (const p of people) {
    const keys = new Set<string>();
    for (const k of keysOf(p)) {
      if (!k) continue;
      if (typeof k === "string") keys.add(k);
      else {
        keys.add(k.key);
        if (!ladders.has(k.key)) ladders.set(k.key, k.up);
      }
    }
    if (keys.size > 1) multi = true;
    if (keys.size) {
      peopleN += 1;
      if (p.verified) peopleV += 1;
    }
    for (const k of keys) {
      const a = acc.get(k) ?? { n: 0, v: 0 };
      a.n += 1;
      if (p.verified) a.v += 1;
      acc.set(k, a);
    }
  }
  const rows: DistInput[] = [...acc].map(([key, a]) => ({ key, n: a.n, nVerified: a.v }));
  if (peopleV < K_MIN) return { status: "suppressed", message: SUPPRESSED_MESSAGE };
  // Groups only add up when each person is in one row, so ladders apply to single-key breakdowns.
  const dist = safeDistribution(rows, !multi && ladders.size ? (key) => ladders.get(key) ?? [] : undefined);
  // A breakdown whose every named row had to be hidden says nothing; show the empty state instead.
  if (dist.status === "ok" && dist.items.length === 0) return { status: "suppressed", message: SUPPRESSED_MESSAGE };
  // When one person can fall in several rows (several goals, several reasons), the base is people, each
  // share is "of people", and there is no meaningful "everything else" row.
  if (dist.status === "ok" && multi) {
    const base = cellWeight(peopleN, peopleV);
    const items = dist.items.map((i) => {
      const a = acc.get(i.key)!;
      return { ...i, pct: sharePct(cellWeight(a.n, a.v) / base) };
    });
    return { status: "ok", total: bandCount(peopleV), items, other: null, multi: true } as SafeDistribution;
  }
  // Keys here are readable labels, so a group's key becomes its label.
  if (dist.status === "ok") return { ...dist, items: dist.items.map((i) => (i.rollup ? { ...i, key: rollupLabel(i.key, i.rollup.sibling) } : i)) };
  return dist;
}

export type Rate = { status: "ok"; pct: number; lo: number; hi: number; band: CountBand } | { status: "suppressed"; message: string };
/** A share with a 90% interval (Jeffreys prior on verification-weighted counts). Suppressed under K_MIN verified. */
export function rateOf<T extends { verified: boolean }>(people: T[], hit: (p: T) => boolean): Rate {
  const verified = people.filter((p) => p.verified).length;
  if (verified < K_MIN) return { status: "suppressed", message: SUPPRESSED_MESSAGE };
  const hits = people.filter(hit);
  const vHits = hits.filter((p) => p.verified).length;
  const n = cellWeight(people.length, verified);
  const x = cellWeight(hits.length, vHits);
  const a = x + 0.5, b = n - x + 0.5;
  return { status: "ok", pct: sharePct(x / n), lo: sharePct(betaQuantile(0.05, a, b)), hi: sharePct(betaQuantile(0.95, a, b)), band: bandCount(verified) };
}

export type BandStat = { status: "ok"; median: string; band: CountBand } | { status: "suppressed"; message: string };
/** Median of a banded value (pay, hours) over verified people who reported it. */
export function medianBandOf<T extends { verified: boolean }>(people: T[], valueOf: (p: T) => string | null | undefined, order: readonly string[]): BandStat {
  const vals = people.filter((p) => p.verified).map(valueOf).filter((x): x is string => Boolean(x) && order.includes(x as string));
  if (vals.length < K_MIN) return { status: "suppressed", message: SUPPRESSED_MESSAGE };
  const idx = vals.map((v) => order.indexOf(v)).sort((a, b) => a - b);
  return { status: "ok", median: order[idx[Math.floor((idx.length - 1) / 2)]], band: bandCount(vals.length) };
}
export const medianComp = (people: Person[], f: (p: Person) => string | null | undefined) => medianBandOf(people, f, COMP_BANDS);
export const medianHours = (people: Person[], f: (p: Person) => string | null | undefined) => medianBandOf(people, f, HOURS_BANDS);

export type NumStat = { status: "ok"; value: number; band: CountBand } | { status: "suppressed"; message: string };
/** Median of a number (years, 1-5 scores) over verified people, rounded to 0.5. */
export function medianOf<T extends { verified: boolean }>(people: T[], valueOf: (p: T) => number | null | undefined): NumStat {
  const vals = people.filter((p) => p.verified).map(valueOf).filter((x): x is number => typeof x === "number" && Number.isFinite(x)).sort((a, b) => a - b);
  if (vals.length < K_MIN) return { status: "suppressed", message: SUPPRESSED_MESSAGE };
  const mid = vals.length % 2 ? vals[(vals.length - 1) / 2] : (vals[vals.length / 2 - 1] + vals[vals.length / 2]) / 2;
  return { status: "ok", value: Math.round(mid * 2) / 2, band: bandCount(vals.length) };
}

// ---------- Labels ----------
export const orgTypeLabel = (type: string) => ORG_TYPE_LABELS[type as OrgType] ?? titleCase(type);
export const familyLabel = (family: string) => titleCase(family);
/** A role at a kind of employer, e.g. "Investment Banking Analyst · Banks". */
export const roleKey = (x: { family: string; orgType: string }) => `${familyLabel(x.family)} · ${orgTypeLabel(x.orgType)}`;
/** roleKey plus the broader groups it rolls up into when too rare to show alone (D-062). */
export const roleKeyUp = (x: { family: string; orgType: string }) => ({ key: roleKey(x), up: roleLadder(x.family, x.orgType) });
/** employerKey plus its broader groups (D-062). */
export const employerKeyUp = (cohort: Cohort, orgId: number, orgType: string) => ({ key: employerKey(cohort, orgId, orgType), up: employerLadder(orgType) });
/** An employer name, or its type when fewer than 15 verified people worked there (§14.5). */
export function employerKey(cohort: Cohort, orgId: number, orgType: string): string {
  const org = cohort.orgs.get(orgId);
  if (org && (cohort.orgPeople.get(orgId) ?? 0) >= SMALL_ORG_MIN) return org.name;
  return `Other ${orgTypeLabel(orgType).toLowerCase()}`;
}
export function employerSlug(cohort: Cohort, name: string): string | null {
  for (const o of cohort.orgs.values()) if (o.name === name) return o.slug;
  return null;
}

/** The position someone held N years after graduating (the latest one started by then and not yet ended). */
export function positionAt(p: Person, yearsOut: number): FactPosition | undefined {
  const year = p.gradYear + yearsOut;
  const held = p.facts.positions.filter((x) => x.start <= year && (x.end === null || x.end >= year));
  return held.sort((a, b) => b.start - a.start || b.seniority - a.seniority)[0];
}
/** People whose career is at least N years past graduation, so "N years out" is observable. */
export const observable = (people: Person[], yearsOut: number, now = new Date()) => people.filter((p) => p.gradYear + yearsOut <= now.getFullYear());

/** Years until the first move up (higher seniority at the same employer), when observed. */
export function yearsToPromotion(p: Person, orgId?: number): number | null {
  const pos = p.facts.positions;
  for (let i = 0; i < pos.length; i++) {
    if (orgId && pos[i].orgId !== orgId) continue;
    const up = pos.slice(i + 1).find((x) => x.orgId === pos[i].orgId && x.seniority > pos[i].seniority);
    if (up) return up.start - pos[i].start;
    if (orgId) return null;
  }
  return null;
}

export const isDemo = (cohort: Cohort) => cohort.demo;

export type BandRange = { status: "ok"; low: string; median: string; high: string; band: CountBand } | { status: "suppressed"; message: string };
/** Middle half of a banded value (25th to 75th percentile band) with its median; needs K_MIN verified reports. */
export function bandRangeOf(people: Person[], valueOf: (p: Person) => string | null | undefined, order: readonly string[]): BandRange {
  const idx = people.filter((p) => p.verified).map(valueOf).map((v) => (v ? order.indexOf(v) : -1)).filter((i) => i >= 0).sort((a, b) => a - b);
  if (idx.length < K_MIN) return { status: "suppressed", message: SUPPRESSED_MESSAGE };
  const q = (f: number) => order[idx[Math.min(idx.length - 1, Math.floor(f * (idx.length - 1)))]];
  return { status: "ok", low: q(0.25), median: q(0.5), high: q(0.75), band: bandCount(idx.length) };
}
