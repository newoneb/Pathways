// Aggregate recompute (spec §13 "Derived", F1/F2/F3/F4/F7). The ONLY writer of the *_agg tables.
// Reads raw submissions, applies the small-org roll-up (§14.5) and verification weights, and writes
// counts that lib/privacy.ts later suppresses, bands and rounds for display.
// The hourly job calls recomputeIfChanged, which skips the whole run when nothing it reads has changed (D-075).
import { and, eq, inArray, sql, type SQL } from "drizzle-orm";
import * as t from "../db/schema";
import { type Db, rowsOf } from "./db";
import { forgetSettings, setSetting, showDemoData } from "./settings";
import { groupNode, joinPath, nodeLevel, orgNode, roleNode, typeNode } from "./nodes";
import { SMALL_ORG_MIN } from "./privacy";
import { median, normalize0to100, shannonEntropy } from "./scoring";
import { COMP_BANDS, HOURS_BANDS } from "./taxonomy";
import { buildStageFacts, forgetBoard, writeStageFacts } from "./board";
import { buildCohortRows, countsAsVerified, writeCohortSnapshot, type CohortPreload } from "./cohort";

export const OPTIONALITY_MIN_N = 20; // §17.3: normalize over nodes with n >= 20
const MAX_PATH_NODES = 5; // 4 hops (§F4)

type Acc = { all: Set<number>; verified: Set<number>; years: number[] };
const acc = (): Acc => ({ all: new Set(), verified: new Set(), years: [] });
const add = (m: Map<string, Acc>, key: string, profileId: number, verified: boolean, years?: number) => {
  let a = m.get(key);
  if (!a) m.set(key, (a = acc()));
  a.all.add(profileId);
  if (verified) a.verified.add(profileId);
  if (years !== undefined) a.years.push(years);
};

function medianBand(values: string[], order: readonly string[]): string | null {
  const idx = values.map((v) => order.indexOf(v)).filter((i) => i >= 0).sort((a, b) => a - b);
  if (idx.length === 0) return null;
  return order[idx[Math.floor((idx.length - 1) / 2)]];
}

export type RecomputeStats = Record<string, number>;

// ---- Skipping runs that would change nothing (D-075) ----------------------------------------------
// Bump when recompute's output changes for the same inputs, so the next hourly run rebuilds everything.
const RECOMPUTE_VERSION = "1";
export const INPUTS_DONE = "recompute_inputs"; // site_settings: fingerprint the last finished run was built from
export const INPUTS_TRIED = "recompute_tried"; // site_settings: fingerprint of the last run that started
// A run that started and never finished is tried again after 3 hours, then 6, 12 and at most daily, so one
// that keeps hitting the server's time limit doesn't read everything every hour.
const RETRY_AFTER_MS = 3 * 60 * 60 * 1000;
const RETRY_MAX_MS = 24 * 60 * 60 * 1000;
const parseTried = (value: string | undefined) => {
  if (!value) return null;
  const at = value.lastIndexOf("#");
  return at < 0 ? { fingerprint: value, attempts: 1 } : { fingerprint: value.slice(0, at), attempts: Number(value.slice(at + 1)) || 1 };
};

/**
 * A digest of everything recompute reads: per table, a row count and a sum of row hashes, worked out inside
 * the database so one short row comes back instead of the tables. Any insert, edit or delete changes it.
 * Only the columns recompute uses from users, roles, orgs and schools, so logins, reminder emails and new
 * employers from the opening watcher don't trigger a rebuild. Includes the demo switch and the deploy.
 */
export async function inputFingerprint(db: Db, synthetic: boolean): Promise<string> {
  const sources: SQL[] = [
    sql`select * from profiles`,
    sql`select id, email_type, verified_at from users`,
    sql`select * from positions`,
    sql`select * from attempts`,
    sql`select * from offers`,
    sql`select * from intentions`,
    sql`select * from checkins`,
    sql`select * from applications`,
    sql`select * from application_events`,
    sql`select * from conversations`,
    sql`select * from club_members`,
    sql`select * from moderation_flags`,
    sql`select id, family, seniority_level from roles`,
    sql`select id, type from orgs where id in (select org_id from positions union select org_id from offers union select org_id from applications)`,
    sql`select id, tier_cluster from schools where id in (select school_id from profiles)`,
  ];
  const digest = (src: SQL) => sql`(select count(*)::text || ':' || coalesce(sum(hashtextextended(x::text, 0)), 0)::text from (${src}) x)`;
  const [row] = rowsOf<{ fp: string }>(await db.execute(sql`select concat_ws('/', ${sql.join(sources.map(digest), sql`, `)}) as fp`));
  return [RECOMPUTE_VERSION, process.env.EXITS_BUILD ?? "", synthetic ? "demo" : "real", row.fp].join("|");
}

/**
 * The hourly entry point: rebuilds only when the inputs changed since the last finished run. Without this,
 * every hour downloaded every profile, position and application and rewrote every aggregate, and each
 * server instance then reloaded the whole cohort, even when nothing had changed.
 */
export async function recomputeIfChanged(db: Db, opts: { includeSynthetic?: boolean; now?: Date } = {}): Promise<RecomputeStats> {
  const synthetic = opts.includeSynthetic ?? (await showDemoData(db));
  const fingerprint = await inputFingerprint(db, synthetic);
  const state = new Map((await db.select().from(t.siteSettings).where(inArray(t.siteSettings.key, [INPUTS_DONE, INPUTS_TRIED]))).map((r) => [r.key, r]));
  if (state.get(INPUTS_DONE)?.value === fingerprint) return { skipped: 1 };
  // The same inputs started recently and never finished (say, cut off by the server's time limit): retrying
  // every hour would only read everything again, so wait a few hours. Admin and demo actions don't wait.
  const row = state.get(INPUTS_TRIED);
  const tried = parseTried(row?.value);
  const now = opts.now ?? new Date();
  const wait = Math.min(RETRY_MAX_MS, RETRY_AFTER_MS * 2 ** ((tried?.attempts ?? 1) - 1));
  if (row && tried?.fingerprint === fingerprint && now.getTime() - row.updatedAt.getTime() < wait) return { skipped: 1, waitingForRetry: 1, attempts: tried.attempts };
  return recompute(db, { ...opts, includeSynthetic: synthetic, fingerprint });
}

export async function recompute(db: Db, opts: { includeSynthetic?: boolean; now?: Date; fingerprint?: string } = {}): Promise<RecomputeStats> {
  // Made-up people count while demo mode is on (D-074); always in development and tests.
  const synthetic = opts.includeSynthetic ?? (await showDemoData(db));
  const now = opts.now ?? new Date();
  const fingerprint = opts.fingerprint ?? (await inputFingerprint(db, synthetic));
  const [triedRow] = await db.select({ value: t.siteSettings.value }).from(t.siteSettings).where(eq(t.siteSettings.key, INPUTS_TRIED));
  const before = parseTried(triedRow?.value);
  await setSetting(db, INPUTS_TRIED, `${fingerprint}#${before?.fingerprint === fingerprint ? before.attempts + 1 : 1}`);
  const [run] = await db.insert(t.recomputeRuns).values({ startedAt: now }).returning({ id: t.recomputeRuns.id });

  // ---- Load raw data ------------------------------------------------------------------------
  // Only rows that can count leave the database: approved profiles, and made-up ones only while demo data
  // is shown (D-075; filtering after download moved every demo row out of the database each hour).
  const countable = and(eq(t.profiles.reviewStatus, "approved"), synthetic ? undefined : eq(t.profiles.isSynthetic, false));
  const countableIds = sql`(select ${t.profiles.id} from ${t.profiles} where ${countable})`;
  const profiles = (
    await db
      .select({
        id: t.profiles.id, userId: t.profiles.userId, schoolId: t.profiles.schoolId, gpaBand: t.profiles.gpaBand, isSynthetic: t.profiles.isSynthetic, verifiedAt: t.profiles.verifiedAt,
        emailType: t.users.emailType, provenance: t.profiles.provenance, reviewStatus: t.profiles.reviewStatus,
        gradYear: t.profiles.gradYear, degreeLevel: t.profiles.degreeLevel, majorCip2: t.profiles.majorCip2, interests: t.profiles.interests, referral: t.profiles.referral,
      })
      .from(t.profiles)
      .innerJoin(t.users, eq(t.users.id, t.profiles.userId))
      .where(countable)
  ).filter((p) => (synthetic || !p.isSynthetic) && p.reviewStatus === "approved"); // pending/rejected rows never count (D-044)
  const flagged = new Set(
    (await db.select({ id: t.moderationFlags.targetId }).from(t.moderationFlags).where(and(eq(t.moderationFlags.targetType, "profile"), eq(t.moderationFlags.status, "open")))).map((r) => Number(r.id)),
  );
  const included = profiles.filter((p) => !flagged.has(p.id));
  const verified = new Map(included.map((p) => [p.id, countsAsVerified(p)])); // D-043
  const profileById = new Map(included.map((p) => [p.id, p]));

  const positions = (
    await db
      .select({
        id: t.positions.id, profileId: t.positions.profileId, orgId: t.positions.orgId, groupId: t.positions.orgGroupId,
        startYear: t.positions.startYear, endYear: t.positions.endYear, compBand: t.positions.compBand, satisfaction: t.positions.satisfaction, hoursBand: t.positions.hoursBand,
        cityId: t.positions.cityId, family: t.roles.family, seniority: t.roles.seniorityLevel, orgType: t.orgs.type,
      })
      .from(t.positions)
      .innerJoin(t.roles, eq(t.roles.id, t.positions.roleId))
      .innerJoin(t.orgs, eq(t.orgs.id, t.positions.orgId))
      .where(sql`${t.positions.profileId} in ${countableIds}`)
  ).filter((p) => profileById.has(p.profileId));
  const schoolIds = [...new Set(included.map((p) => p.schoolId).filter((x): x is number => x !== null))];
  const schoolTier = new Map<number, number>();
  for (let i = 0; i < schoolIds.length; i += 1000) {
    for (const s of await db.select({ id: t.schools.id, tier: t.schools.tierCluster }).from(t.schools).where(inArray(t.schools.id, schoolIds.slice(i, i + 1000)))) schoolTier.set(s.id, s.tier ?? 4);
  }
  const attempts = (
    await db
      .select({ profileId: t.attempts.profileId, trackId: t.attempts.trackId, cycleYear: t.attempts.cycleYear, stageReached: t.attempts.stageReached, outcome: t.attempts.outcome, nextPositionId: t.attempts.nextPositionId })
      .from(t.attempts)
      .where(sql`${t.attempts.profileId} in ${countableIds}`)
  ).filter((a) => profileById.has(a.profileId));

  // ---- §14.5 small-org roll-up: orgs and groups need 15+ distinct verified profiles ------------
  const orgPeople = new Map<number, Set<number>>();
  const groupPeople = new Map<number, Set<number>>();
  for (const p of positions) {
    if (!verified.get(p.profileId)) continue;
    if (!orgPeople.has(p.orgId)) orgPeople.set(p.orgId, new Set());
    orgPeople.get(p.orgId)!.add(p.profileId);
    if (p.groupId) {
      if (!groupPeople.has(p.groupId)) groupPeople.set(p.groupId, new Set());
      groupPeople.get(p.groupId)!.add(p.profileId);
    }
  }
  const orgShown = (id: number) => (orgPeople.get(id)?.size ?? 0) >= SMALL_ORG_MIN;
  const groupShown = (id: number | null) => id !== null && (groupPeople.get(id)?.size ?? 0) >= SMALL_ORG_MIN;

  // Every level a position belongs to.
  const levelsOf = (p: (typeof positions)[number]) => {
    const keys = [roleNode(p.family, p.orgType), typeNode(p.orgType)];
    if (orgShown(p.orgId)) keys.push(orgNode(p.orgType, p.orgId));
    if (orgShown(p.orgId) && groupShown(p.groupId)) keys.push(groupNode(p.orgType, p.orgId, p.groupId!));
    return keys;
  };

  // ---- Walk each person's ordered positions --------------------------------------------------
  const byProfile = new Map<number, typeof positions>();
  for (const p of positions) {
    if (!byProfile.has(p.profileId)) byProfile.set(p.profileId, []);
    byProfile.get(p.profileId)!.push(p);
  }
  const transitions = new Map<string, Acc>(); // "from\u0000to"
  const nodePeople = new Map<string, Acc>();
  const nodeTenure = new Map<string, number[]>();
  const nodeSatisfaction = new Map<string, number[]>();
  const nodeComp = new Map<string, string[]>();
  const nodeHours = new Map<string, string[]>();
  const paths = new Map<string, Acc>();
  const push = <T>(m: Map<string, T[]>, k: string, v: T) => (m.get(k) ?? m.set(k, []).get(k)!).push(v);

  for (const [profileId, list] of byProfile) {
    const v = verified.get(profileId) ?? false;
    list.sort((a, b) => a.startYear - b.startYear || a.id - b.id);
    for (const p of list) {
      for (const key of levelsOf(p)) {
        add(nodePeople, key, profileId, v);
        if (v && p.satisfaction) push(nodeSatisfaction, key, p.satisfaction);
        if (v && p.compBand) push(nodeComp, key, p.compBand);
        if (v && p.hoursBand) push(nodeHours, key, p.hoursBand);
      }
    }
    for (let i = 0; i < list.length - 1; i++) {
      const a = list[i];
      const b = list[i + 1];
      const years = b.startYear - a.startYear;
      const to = roleNode(b.family, b.orgType);
      for (const from of levelsOf(a)) {
        add(transitions, `${from}\u0000${to}`, profileId, v, years);
        if (v) push(nodeTenure, from, years);
      }
    }
    // C4: observed role-level sequences, consecutive duplicates collapsed, windows of 2..5 nodes.
    const seq: { node: string; year: number }[] = [];
    for (const p of list) {
      const node = roleNode(p.family, p.orgType);
      if (seq.length === 0 || seq[seq.length - 1].node !== node) seq.push({ node, year: p.startYear });
    }
    const seen = new Set<string>();
    for (let i = 0; i < seq.length; i++) {
      for (let j = i + 1; j < Math.min(seq.length, i + MAX_PATH_NODES); j++) {
        const nodes = seq.slice(i, j + 1).map((s) => s.node);
        const key = joinPath(nodes);
        if (seen.has(key)) continue;
        seen.add(key);
        add(paths, key, profileId, v, seq[j].year - seq[i].year);
      }
    }
  }

  // ---- Track outcomes with grouping sets over (school tier, GPA band) and next node -----------
  const posById = new Map(positions.map((p) => [p.id, p]));
  const outcomes = new Map<string, Acc>();
  for (const a of attempts) {
    const p = profileById.get(a.profileId)!;
    const v = verified.get(a.profileId) ?? false;
    const tier = p.schoolId ? (schoolTier.get(p.schoolId) ?? 4) : 0;
    const next = a.nextPositionId ? posById.get(a.nextPositionId) : undefined;
    const nextKey = next ? roleNode(next.family, next.orgType) : "?";
    for (const tierDim of [null, tier]) {
      for (const gpaDim of p.gpaBand ? [null, p.gpaBand] : [null]) {
        for (const nextDim of [null, nextKey]) {
          add(outcomes, JSON.stringify([a.trackId, a.outcome, nextDim, tierDim, gpaDim]), a.profileId, v);
        }
      }
    }
  }

  // ---- Schools (F7) ---------------------------------------------------------------------------
  const schoolAcc = new Map<string, Acc>();
  const schoolTrackAcc = new Map<string, Acc>();
  for (const p of included) if (p.schoolId) add(schoolAcc, String(p.schoolId), p.id, verified.get(p.id) ?? false);
  for (const a of attempts) {
    const p = profileById.get(a.profileId)!;
    if (p.schoolId) add(schoolTrackAcc, `${p.schoolId}|${a.trackId}`, p.id, verified.get(p.id) ?? false);
  }
  const schoolRows = [...schoolAcc].map(([id, s]) => ({ schoolId: Number(id), n: s.all.size, nVerified: s.verified.size, rank: null as number | null }));
  schoolRows.sort((a, b) => b.nVerified - a.nVerified || b.n - a.n || a.schoolId - b.schoolId);
  let rank = 0;
  let prev = -1;
  schoolRows.forEach((r, i) => {
    if (r.nVerified !== prev) rank = i + 1;
    prev = r.nVerified;
    r.rank = r.nVerified > 0 ? rank : null;
  });

  // ---- Node stats + optionality (§17.3) ---------------------------------------------------------
  const outByNode = new Map<string, number[]>();
  const nOutByNode = new Map<string, Set<number>>();
  for (const [key, a] of transitions) {
    const [from] = key.split("\u0000");
    push(outByNode, from, a.verified.size);
    if (!nOutByNode.has(from)) nOutByNode.set(from, new Set());
    for (const id of a.verified) nOutByNode.get(from)!.add(id);
  }
  const nodeRows = [...nodePeople].map(([node, a]) => {
    const nOut = nOutByNode.get(node)?.size ?? 0;
    const sat = median(nodeSatisfaction.get(node) ?? []);
    return {
      node,
      level: nodeLevel(node),
      n: a.all.size,
      nVerified: a.verified.size,
      nOut,
      entropy: nOut > 0 ? shannonEntropy(outByNode.get(node) ?? []) : null,
      optionality: null as number | null,
      medianYears: median(nodeTenure.get(node) ?? []),
      medianSatisfaction: (nodeSatisfaction.get(node)?.length ?? 0) >= 5 ? sat : null,
      medianCompBand: (nodeComp.get(node)?.length ?? 0) >= 5 ? medianBand(nodeComp.get(node)!, COMP_BANDS) : null,
      medianHoursBand: (nodeHours.get(node)?.length ?? 0) >= 5 ? medianBand(nodeHours.get(node)!, HOURS_BANDS) : null,
    };
  });
  for (const level of ["role", "org", "group", "type"]) {
    const eligible = nodeRows.filter((r) => r.level === level && r.nOut >= OPTIONALITY_MIN_N && r.entropy !== null);
    const scores = normalize0to100(eligible.map((r) => r.entropy!));
    eligible.forEach((r, i) => (r.optionality = scores[i]));
  }

  // ---- Write everything in one transaction ------------------------------------------------------
  const transitionRows = [...transitions].map(([key, a]) => {
    const [fromNode, toNode] = key.split("\u0000");
    return { fromNode, toNode, n: a.all.size, nVerified: a.verified.size, medianYears: median(a.years) };
  });
  const pathRows = [...paths].map(([path, a]) => ({ path, hops: path.split(" > ").length - 1, n: a.all.size, nVerified: a.verified.size, medianYears: median(a.years) }));
  const outcomeRows = [...outcomes].map(([key, a]) => {
    const [trackId, outcome, nextNode, schoolTierDim, gpaBand] = JSON.parse(key);
    return { trackId, outcome, nextNode, schoolTier: schoolTierDim, gpaBand, majorCip2: null, n: a.all.size, nVerified: a.verified.size };
  });
  const schoolTrackRows = [...schoolTrackAcc].map(([key, a]) => {
    const [schoolId, trackId] = key.split("|").map(Number);
    return { schoolId, trackId, n: a.all.size, nVerified: a.verified.size };
  });

  // The snapshot reuses the profiles, positions and attempts read above instead of reading them again.
  const preload: CohortPreload = {
    profiles: included.map((p) => ({ id: p.id, schoolId: p.schoolId, gradYear: p.gradYear, degreeLevel: p.degreeLevel, majorCip2: p.majorCip2, gpaBand: p.gpaBand, interests: p.interests, provenance: p.provenance, referral: p.referral })),
    positions: positions.map((p) => ({
      id: p.id, profileId: p.profileId, orgId: p.orgId, groupId: p.groupId, start: p.startYear, end: p.endYear, comp: p.compBand, hours: p.hoursBand,
      sat: p.satisfaction, cityId: p.cityId, family: p.family, seniority: p.seniority, orgType: p.orgType,
    })),
    attempts,
  };
  const cohortRows = await buildCohortRows(db, included.map((p) => ({ id: p.id, userId: p.userId, verified: verified.get(p.id) ?? false })), preload);

  const stageRows = await buildStageFacts(db, { includeSynthetic: synthetic });
  await db.transaction(async (tx) => {
    await writeCohortSnapshot(tx, cohortRows, run.id);
    await writeStageFacts(tx, stageRows);
    for (const table of [t.transitionsAgg, t.pathCountsAgg, t.trackOutcomesAgg, t.nodeStatsAgg, t.schoolStatsAgg, t.schoolTrackAgg]) {
      await tx.delete(table);
    }
    const chunks = async <T>(rows: T[], insert: (c: T[]) => Promise<unknown>) => {
      for (let i = 0; i < rows.length; i += 500) await insert(rows.slice(i, i + 500));
    };
    await chunks(transitionRows, (c) => tx.insert(t.transitionsAgg).values(c));
    await chunks(pathRows, (c) => tx.insert(t.pathCountsAgg).values(c));
    await chunks(outcomeRows, (c) => tx.insert(t.trackOutcomesAgg).values(c));
    await chunks(nodeRows, (c) => tx.insert(t.nodeStatsAgg).values(c));
    await chunks(schoolRows, (c) => tx.insert(t.schoolStatsAgg).values(c));
    await chunks(schoolTrackRows, (c) => tx.insert(t.schoolTrackAgg).values(c));
  });

  const stats = {
    profiles: included.length,
    verified: [...verified.values()].filter(Boolean).length,
    transitions: transitionRows.length,
    paths: pathRows.length,
    trackOutcomes: outcomeRows.length,
    nodes: nodeRows.length,
    schools: schoolRows.length,
    cohort: cohortRows.length,
    demo: synthetic ? 1 : 0,
  };
  await db.update(t.recomputeRuns).set({ finishedAt: new Date(), stats }).where(eq(t.recomputeRuns.id, run.id));
  await setSetting(db, INPUTS_DONE, fingerprint);
  forgetSettings();
  forgetBoard();
  return stats;
}

/** Last finished recompute, for admin. */
export async function lastRecompute(db: Db) {
  const [row] = await db.select().from(t.recomputeRuns).orderBy(sql`${t.recomputeRuns.id} desc`).limit(1);
  return row ?? null;
}
