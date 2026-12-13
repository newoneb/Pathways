// Read side for public pages. Every number returned here has passed through lib/privacy.ts:
// pages receive bands, rounded shares and "suppressed" markers, never raw counts or rows.
import { and, asc, eq, inArray, isNotNull, isNull, like, ne, sql } from "drizzle-orm";
import * as t from "../db/schema";
import type { Db } from "./db";
import { groupNode, orgNode, parseNode, roleNode, roleNodeLabel, typeNode } from "./nodes";
import { rankReversePaths, type RankedPath } from "./paths";
import { nodeLadder, rollupLabel } from "./rollup";
import {
  SMALL_ORG_MIN,
  SUPPRESSED_MESSAGE,
  cellWeight,
  publicCount,
  safeDistribution,
  sharePct,
  type CountBand,
  type SafeDistribution,
} from "./privacy";
import { countryName, GPA_BANDS, naicsLabel, ORG_TYPE_LABELS, OUTCOME_LABELS, type OrgType, type Outcome } from "./taxonomy";

export type Labeled<T> = T & { label: string };
export type LabeledDistribution =
  | { status: "suppressed"; message: string }
  | { status: "ok"; total: CountBand; items: Labeled<{ key: string; band: CountBand; pct: number; rollup?: { sibling: boolean } }>[]; other: { band: CountBand; pct: number } | null };

function label(dist: SafeDistribution, toLabel: (key: string) => string): LabeledDistribution {
  if (dist.status !== "ok") return dist;
  return { ...dist, items: dist.items.map((i) => ({ ...i, label: i.rollup ? rollupLabel(i.key, i.rollup.sibling) : toLabel(i.key) })) };
}

export type NodeSummary = {
  people: ReturnType<typeof publicCount>;
  medianYears: number | null;
  optionality: number | null;
  medianSatisfaction: number | null;
  medianCompBand: string | null;
  medianHoursBand: string | null;
};

async function nodeSummary(db: Db, node: string): Promise<NodeSummary | null> {
  const [s] = await db.select().from(t.nodeStatsAgg).where(eq(t.nodeStatsAgg.node, node));
  if (!s) return null;
  const visible = s.nVerified >= 5;
  return {
    people: publicCount(s.nVerified),
    medianYears: visible && s.nOut >= 5 ? s.medianYears : null,
    optionality: s.optionality,
    medianSatisfaction: s.medianSatisfaction,
    medianCompBand: s.medianCompBand,
    medianHoursBand: s.medianHoursBand,
  };
}

async function destinationsFrom(db: Db, from: string): Promise<{ dist: LabeledDistribution; gradSchool: { pct: number } | null }> {
  const rows = await db.select().from(t.transitionsAgg).where(eq(t.transitionsAgg.fromNode, from));
  const dist = label(
    safeDistribution(rows.map((r) => ({ key: r.toNode, n: r.n, nVerified: r.nVerified })), nodeLadder),
    roleNodeLabel,
  );
  // Share going to graduate school: one merged cell, shown only when it alone reaches k.
  const school = rows.filter((r) => parseNode(r.toNode).orgType === "school");
  const schoolVerified = school.reduce((s, r) => s + r.nVerified, 0);
  const totalWeight = rows.reduce((s, r) => s + cellWeight(r.n, r.nVerified), 0);
  const schoolWeight = school.reduce((s, r) => s + cellWeight(r.n, r.nVerified), 0);
  const gradSchool = dist.status === "ok" && schoolVerified >= 5 && totalWeight > 0 ? { pct: sharePct(schoolWeight / totalWeight) } : null;
  return { dist, gradSchool };
}

// ---------------------------------------------------------------------------------------------
// F2: /exits/[org]/[group?]
// ---------------------------------------------------------------------------------------------
/** One line of plain facts about an org from the directory: type, industry, place, ticker. */
export function orgDateline(org: { type: string; naics2: string | null; city: string | null; state: string | null; country: string | null; ticker: string | null }): string[] {
  const place = [org.city, org.state ?? (org.country && org.country !== "US" ? countryName(org.country) : null)].filter(Boolean).join(", ");
  return [ORG_TYPE_LABELS[org.type as OrgType], org.naics2 ? naicsLabel(org.naics2) : null, place || null, org.ticker ? `Ticker ${org.ticker}` : null].filter(
    (x, i, a): x is string => Boolean(x) && a.indexOf(x) === i,
  );
}

export type ExitsView =
  | { status: "not_found" }
  | { status: "rolled_up"; orgName: string; orgType: string; orgTypeLabel: string; groupName?: string; dateline: string[] }
  | {
      status: "ok";
      orgId: number;
      groupId: number | null;
      orgName: string;
      orgSlug: string;
      orgTypeLabel: string;
      dateline: string[];
      groupName?: string;
      groups: { name: string; slug: string }[];
      summary: NodeSummary;
      destinations: LabeledDistribution;
      gradSchool: { pct: number } | null;
    };

export async function getExits(db: Db, orgSlug: string, groupSlug?: string): Promise<ExitsView> {
  const [org] = await db.select().from(t.orgs).where(eq(t.orgs.slug, orgSlug));
  if (!org) return { status: "not_found" };
  let group: typeof t.orgGroups.$inferSelect | undefined;
  if (groupSlug) {
    [group] = await db.select().from(t.orgGroups).where(and(eq(t.orgGroups.orgId, org.id), eq(t.orgGroups.slug, groupSlug)));
    if (!group) return { status: "not_found" };
  }
  const typeLabel = ORG_TYPE_LABELS[org.type as OrgType];
  const node = group ? groupNode(org.type, org.id, group.id) : orgNode(org.type, org.id);
  const summary = await nodeSummary(db, node);
  // No node row means the org (or group) has fewer than 15 verified profiles and was rolled up (§14.5).
  if (!summary) return { status: "rolled_up", orgName: org.name, orgType: org.type, orgTypeLabel: typeLabel, groupName: group?.name, dateline: orgDateline(org) };

  const groupRows = await db.select({ id: t.orgGroups.id, name: t.orgGroups.name, slug: t.orgGroups.slug }).from(t.orgGroups).where(eq(t.orgGroups.orgId, org.id)).orderBy(asc(t.orgGroups.name));
  const shownGroups = groupRows.length
    ? new Set(
        (await db.select({ node: t.nodeStatsAgg.node }).from(t.nodeStatsAgg).where(inArray(t.nodeStatsAgg.node, groupRows.map((g) => groupNode(org.type, org.id, g.id))))).map((r) => r.node),
      )
    : new Set<string>();
  const { dist, gradSchool } = await destinationsFrom(db, node);
  return {
    status: "ok",
    orgId: org.id,
    groupId: group?.id ?? null,
    orgName: org.name,
    orgSlug: org.slug,
    orgTypeLabel: typeLabel,
    dateline: orgDateline(org),
    groupName: group?.name,
    groups: groupRows.filter((g) => shownGroups.has(groupNode(org.type, org.id, g.id))).map((g) => ({ name: g.name, slug: g.slug })),
    summary,
    destinations: dist,
    gradSchool,
  };
}

/** Exits from a whole org type (where rolled-up small orgs point). */
export async function getTypeExits(db: Db, orgType: string) {
  const node = typeNode(orgType);
  const summary = await nodeSummary(db, node);
  if (!summary) return null;
  const { dist, gradSchool } = await destinationsFrom(db, node);
  return { summary, destinations: dist, gradSchool };
}

// ---------------------------------------------------------------------------------------------
// F3: /plan-b/[track]
// ---------------------------------------------------------------------------------------------
export type PlanBView =
  | { status: "not_found" }
  | {
      status: "ok";
      track: { id: number; name: string; slug: string };
      tier: number | null;
      gpa: string | null;
      outcomes: LabeledDistribution;
      noOffer: LabeledDistribution;
    };

const sameDim = <T>(col: Parameters<typeof eq>[0], v: T | null) => (v === null ? isNull(col) : eq(col, v as never));

export async function getPlanB(db: Db, trackSlug: string, filters: { tier?: number | null; gpa?: string | null } = {}): Promise<PlanBView> {
  const [track] = await db.select({ id: t.tracks.id, name: t.tracks.name, slug: t.tracks.slug }).from(t.tracks).where(eq(t.tracks.slug, trackSlug));
  if (!track) return { status: "not_found" };
  const tier = filters.tier ?? null;
  const gpa = filters.gpa && (GPA_BANDS as readonly string[]).includes(filters.gpa) ? filters.gpa : null;
  const base = and(eq(t.trackOutcomesAgg.trackId, track.id), sameDim(t.trackOutcomesAgg.schoolTier, tier), sameDim(t.trackOutcomesAgg.gpaBand, gpa));

  const outcomeRows = await db.select().from(t.trackOutcomesAgg).where(and(base, isNull(t.trackOutcomesAgg.nextNode)));
  const outcomes = label(
    safeDistribution(outcomeRows.map((r) => ({ key: r.outcome, n: r.n, nVerified: r.nVerified }))),
    (k) => OUTCOME_LABELS[k as Outcome] ?? k,
  );
  const nextRows = await db
    .select()
    .from(t.trackOutcomesAgg)
    .where(and(base, eq(t.trackOutcomesAgg.outcome, "no_offer"), isNotNull(t.trackOutcomesAgg.nextNode), ne(t.trackOutcomesAgg.nextNode, "?")));
  const noOffer = label(safeDistribution(nextRows.map((r) => ({ key: r.nextNode!, n: r.n, nVerified: r.nVerified })), nodeLadder), roleNodeLabel);
  return { status: "ok", track, tier, gpa, outcomes, noOffer };
}

/** F3 acceptance: tracks with at least 5 verified no-offer attempts get a page (and a sitemap entry). */
export async function planBTracks(db: Db): Promise<{ slug: string; name: string }[]> {
  const rows = await db
    .select({ slug: t.tracks.slug, name: t.tracks.name, n: t.trackOutcomesAgg.nVerified })
    .from(t.trackOutcomesAgg)
    .innerJoin(t.tracks, eq(t.tracks.id, t.trackOutcomesAgg.trackId))
    .where(and(eq(t.trackOutcomesAgg.outcome, "no_offer"), isNull(t.trackOutcomesAgg.nextNode), isNull(t.trackOutcomesAgg.schoolTier), isNull(t.trackOutcomesAgg.gpaBand)));
  return rows.filter((r) => r.n >= 5).map(({ slug, name }) => ({ slug, name })).sort((a, b) => a.name.localeCompare(b.name));
}

// ---------------------------------------------------------------------------------------------
// F4: /how-to-become/[target]
// ---------------------------------------------------------------------------------------------
export type RouteView = { steps: { key: string; label: string }[]; band: CountBand; medianYears: number | null };
export type HowToBecomeView =
  | { status: "not_found" }
  | { status: "ok"; targetName: string; family: string; top: RouteView[]; unusual: RouteView[]; suppressed: boolean };

export async function getHowToBecome(db: Db, target: string): Promise<HowToBecomeView> {
  let family: string | null = null;
  let targetName = "";
  const [role] = await db.select().from(t.roles).where(eq(t.roles.slug, target));
  if (role) {
    family = role.family;
    targetName = role.name;
  } else {
    const [track] = await db.select().from(t.tracks).where(eq(t.tracks.slug, target));
    if (track?.targetFamily) {
      family = track.targetFamily;
      targetName = track.name;
    }
  }
  if (!family) return { status: "not_found" };

  const pathRows = await db.select().from(t.pathCountsAgg).where(like(t.pathCountsAgg.path, `%${family}|%`));
  const edgeRows = await db.select().from(t.transitionsAgg).where(and(like(t.transitionsAgg.fromNode, "%|*|*"), sql`${t.transitionsAgg.fromNode} not like '*|%'`));
  const ranked = rankReversePaths(
    pathRows.map((r) => ({ path: r.path, n: r.n, nVerified: r.nVerified, medianYears: r.medianYears })),
    edgeRows.map((e) => ({ from: e.fromNode, to: e.toNode, n: e.nVerified })),
    family,
  );
  const view = (p: RankedPath): RouteView => ({
    steps: p.nodes.map((key) => ({ key, label: roleNodeLabel(key) + " · " + (ORG_TYPE_LABELS[parseNode(key).orgType as OrgType] ?? "") })),
    band: publicCount(p.nVerified).status === "ok" ? (publicCount(p.nVerified) as { band: CountBand }).band : "5-9",
    medianYears: p.medianYears,
  });
  return { status: "ok", targetName, family, top: ranked.top.map(view), unusual: ranked.unusual.map(view), suppressed: ranked.top.length === 0 };
}

/** Targets with at least one route seen 5+ times (for the sitemap and the index). */
export async function howToBecomeTargets(db: Db): Promise<{ slug: string; name: string }[]> {
  const paths = await db.select({ path: t.pathCountsAgg.path }).from(t.pathCountsAgg).where(sql`${t.pathCountsAgg.nVerified} >= 5`);
  const families = new Set(paths.map((p) => parseNode(p.path.split(" > ").at(-1)!).family));
  const roles = await db.select({ slug: t.roles.slug, name: t.roles.name, family: t.roles.family }).from(t.roles);
  const tracks = await db.select({ slug: t.tracks.slug, name: t.tracks.name, family: t.tracks.targetFamily }).from(t.tracks);
  return [...tracks, ...roles].filter((r) => r.family && families.has(r.family)).map(({ slug, name }) => ({ slug, name }));
}

// ---------------------------------------------------------------------------------------------
// F7: /schools/[school]
// ---------------------------------------------------------------------------------------------
export type SchoolView =
  | { status: "not_found" }
  | {
      status: "ok";
      school: { id: number; name: string; slug: string; state: string | null; city: string | null; country: string; website: string | null; opeid: string | null };
      paths: ReturnType<typeof publicCount>;
      rank: number | null;
      rankedSchools: number;
      coverage: { track: string; slug: string; cell: ReturnType<typeof publicCount> }[];
    };

export async function getSchool(db: Db, slug: string): Promise<SchoolView> {
  const [school] = await db
    .select({ id: t.schools.id, name: t.schools.name, slug: t.schools.slug, state: t.schools.state, city: t.schools.city, country: t.schools.country, website: t.schools.website, opeid: t.schools.opeid })
    .from(t.schools)
    .where(eq(t.schools.slug, slug));
  if (!school) return { status: "not_found" };
  const [stats] = await db.select().from(t.schoolStatsAgg).where(eq(t.schoolStatsAgg.schoolId, school.id));
  const [{ ranked }] = await db.select({ ranked: sql<number>`count(*)::int` }).from(t.schoolStatsAgg).where(isNotNull(t.schoolStatsAgg.rank));
  const tracks = await db.select().from(t.tracks).orderBy(asc(t.tracks.name));
  const cov = await db.select().from(t.schoolTrackAgg).where(eq(t.schoolTrackAgg.schoolId, school.id));
  const byTrack = new Map(cov.map((c) => [c.trackId, c.nVerified]));
  return {
    status: "ok",
    school,
    paths: publicCount(stats?.nVerified ?? 0),
    rank: stats && stats.nVerified >= 5 ? stats.rank : null,
    rankedSchools: Number(ranked ?? 0),
    coverage: tracks.map((tr) => ({ track: tr.name, slug: tr.slug, cell: publicCount(byTrack.get(tr.id) ?? 0) })),
  };
}

export async function schoolLeaderboard(db: Db, limit = 10) {
  const rows = await db
    .select({ name: t.schools.name, slug: t.schools.slug, nVerified: t.schoolStatsAgg.nVerified, rank: t.schoolStatsAgg.rank })
    .from(t.schoolStatsAgg)
    .innerJoin(t.schools, eq(t.schools.id, t.schoolStatsAgg.schoolId))
    .where(sql`${t.schoolStatsAgg.nVerified} >= 5`)
    .orderBy(asc(t.schoolStatsAgg.rank))
    .limit(limit);
  return rows.map((r) => ({ name: r.name, slug: r.slug, rank: r.rank, paths: publicCount(r.nVerified) }));
}

// ---------------------------------------------------------------------------------------------
// Sitemap: only pages above the privacy threshold (spec §18).
// ---------------------------------------------------------------------------------------------
export async function sitemapEntries(db: Db): Promise<string[]> {
  const orgNodes = await db.select({ node: t.nodeStatsAgg.node }).from(t.nodeStatsAgg).where(and(eq(t.nodeStatsAgg.level, "org"), sql`${t.nodeStatsAgg.nVerified} >= ${SMALL_ORG_MIN}`));
  const orgIds = orgNodes.map((r) => Number(parseNode(r.node).orgId));
  const orgs = orgIds.length ? await db.select({ id: t.orgs.id, slug: t.orgs.slug }).from(t.orgs).where(inArray(t.orgs.id, orgIds)) : [];
  const groupNodes = await db.select({ node: t.nodeStatsAgg.node }).from(t.nodeStatsAgg).where(eq(t.nodeStatsAgg.level, "group"));
  const groupIds = groupNodes.map((r) => Number(parseNode(r.node).groupId));
  const groups = groupIds.length
    ? await db.select({ slug: t.orgGroups.slug, orgSlug: t.orgs.slug }).from(t.orgGroups).innerJoin(t.orgs, eq(t.orgs.id, t.orgGroups.orgId)).where(inArray(t.orgGroups.id, groupIds))
    : [];
  const schools = await db
    .select({ slug: t.schools.slug })
    .from(t.schoolStatsAgg)
    .innerJoin(t.schools, eq(t.schools.id, t.schoolStatsAgg.schoolId))
    .where(sql`${t.schoolStatsAgg.nVerified} >= 5`);
  // Class pages (school × graduating class) and Plan B report pages (school × goal, D-063) with five or more
  // verified people, from keys recompute stored with the snapshot (D-075): the sitemap is fetched by every
  // crawler, and loading the whole cohort for it moved the full snapshot out of the database each time.
  const { cohortPages, loadCohort, snapshotPages } = await import("./cohort");
  const pages = (await snapshotPages(db)) ?? cohortPages((await loadCohort(db)).people);
  const split = (keys: string[]) => keys.map((k) => k.split("|").map(Number) as [number, number]);
  const classKeys = split(pages.classes);
  const reportKeys = split(pages.reports);
  const pageSchoolIds = [...new Set([...classKeys, ...reportKeys].map(([sid]) => sid))];
  const pageSchools = new Map(
    (pageSchoolIds.length ? await db.select({ id: t.schools.id, slug: t.schools.slug }).from(t.schools).where(inArray(t.schools.id, pageSchoolIds)) : []).map((s) => [s.id, s.slug]),
  );
  const trackSlugs = new Map((await db.select({ id: t.tracks.id, slug: t.tracks.slug }).from(t.tracks)).map((x) => [x.id, x.slug]));
  const classPages = classKeys.flatMap(([sid, y]) => (pageSchools.has(sid) ? [`/schools/${pageSchools.get(sid)}/${y}`] : []));
  const reportPages = reportKeys.flatMap(([sid, tid]) => (pageSchools.has(sid) && trackSlugs.has(tid) ? [`/reports/${pageSchools.get(sid)}/${trackSlugs.get(tid)}`] : []));
  return [
    "/",
    "/careers",
    "/live",
    "/explore",
    "/twins",
    "/compare",
    "/compare?c=type:bank,type:consulting&goal=private-equity",
    "/compare?c=type:corp,type:startup",
    "/compare?c=role:investment-banking-analyst,role:transaction-advisory-associate&goal=private-equity",
    "/plan-b",
    "/schools",
    "/satisfaction",
    "/satisfaction?by=role",
    "/satisfaction?by=employer",
    "/satisfaction?by=school",
    "/tracker",
    "/wrapped",
    "/submit",
    "/privacy",
    ...classPages,
    ...orgs.map((o) => `/exits/${o.slug}`),
    ...groups.map((g) => `/exits/${g.orgSlug}/${g.slug}`),
    ...(await planBTracks(db)).flatMap((tr) => [`/plan-b/${tr.slug}`, `/reports/all/${tr.slug}`]),
    ...reportPages,
    ...(await howToBecomeTargets(db)).map((x) => `/how-to-become/${x.slug}`),
    ...schools.map((s) => `/schools/${s.slug}`),
  ];
}

/** NAICS sector of a firm, for the labeled Census J2J panel. */
export async function orgNaics2(db: Db, slug: string): Promise<string | null> {
  const [org] = await db.select({ naics2: t.orgs.naics2 }).from(t.orgs).where(eq(t.orgs.slug, slug));
  return org?.naics2 ?? null;
}

/** Selectivity bucket of a school, for matching (§17.1). Taxonomy data, not personal data. */
export async function schoolTier(db: Db, schoolId: number | null): Promise<number | null> {
  if (!schoolId) return null;
  const [s] = await db.select({ tier: t.schools.tierCluster }).from(t.schools).where(eq(t.schools.id, schoolId));
  return s?.tier ?? null;
}

export async function schoolById(db: Db, id: number) {
  const [s] = await db.select({ id: t.schools.id, name: t.schools.name, opeid: t.schools.opeid }).from(t.schools).where(eq(t.schools.id, id));
  return s ?? null;
}

export async function trackOptions(db: Db) {
  return db.select({ id: t.tracks.id, name: t.tracks.name, slug: t.tracks.slug }).from(t.tracks).orderBy(asc(t.tracks.name));
}

export async function cityOptions(db: Db) {
  return db.select({ id: t.cities.id, name: t.cities.name }).from(t.cities).orderBy(asc(t.cities.name));
}

export { SUPPRESSED_MESSAGE, roleNode };

/** Live directory sizes for the home page. */
export async function directoryCounts(db: Db): Promise<{ orgs: number; schools: number }> {
  const [o] = await db.select({ n: sql<number>`count(*)::int` }).from(t.orgs).where(ne(t.orgs.slug, "pending-review"));
  const [s] = await db.select({ n: sql<number>`count(*)::int` }).from(t.schools);
  return { orgs: Number(o.n), schools: Number(s.n) };
}

/** Firms named on the home page, in the order given, when they exist. */
export async function orgsByName(db: Db, names: string[]): Promise<{ name: string; slug: string }[]> {
  const rows = await db.select({ name: t.orgs.name, slug: t.orgs.slug }).from(t.orgs).where(inArray(t.orgs.name, names));
  return names.map((n) => rows.find((r) => r.name === n)).filter((r): r is { name: string; slug: string } => Boolean(r));
}
