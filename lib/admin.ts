// F8 admin: metrics, queues, taxonomy edits. Admin-only callers (checked in app/admin).
import { and, asc, desc, eq, gte, isNotNull, sql } from "drizzle-orm";
import * as t from "../db/schema";
import type { Db } from "./db";
import { slugify } from "./slug";

export async function isAdmin(db: Db, userId: string | null): Promise<boolean> {
  if (!userId) return false;
  const [u] = await db.select({ isAdmin: t.users.isAdmin, verifiedAt: t.users.verifiedAt }).from(t.users).where(eq(t.users.id, userId));
  return Boolean(u?.isAdmin && u.verifiedAt);
}

export async function metrics(db: Db, now = new Date()) {
  const since = new Date(now.getTime() - 8 * 7 * 24 * 3600 * 1000);
  const weekly = await db
    .select({
      week: sql<string>`to_char(date_trunc('week', ${t.profiles.createdAt}), 'YYYY-MM-DD')`,
      submissions: sql<number>`count(*)::int`,
      verified: sql<number>`count(${t.profiles.verifiedAt})::int`,
    })
    .from(t.profiles)
    .where(and(gte(t.profiles.createdAt, since), eq(t.profiles.isSynthetic, false)))
    .groupBy(sql`1`)
    .orderBy(sql`1`);
  const events = await db
    .select({ name: t.dailyEvents.name, count: sql<number>`sum(${t.dailyEvents.count})::int` })
    .from(t.dailyEvents)
    .where(gte(t.dailyEvents.day, since.toISOString().slice(0, 10)))
    .groupBy(t.dailyEvents.name);
  const ev = Object.fromEntries(events.map((e) => [e.name, Number(e.count)]));
  const [cov] = await db
    .select({
      schoolTrackCells: sql<number>`(select count(*)::int from school_track_agg where n_verified >= 5)`,
      firmGroupCells: sql<number>`(select count(*)::int from node_stats_agg where level = 'group' and n_verified >= 5)`,
      firmCells: sql<number>`(select count(*)::int from node_stats_agg where level = 'org' and n_verified >= 5)`,
    })
    .from(sql`(select 1) x`);
  return {
    weekly,
    wallViews: ev.wall_view ?? 0,
    submitCompletes: ev.submit_complete ?? 0,
    conversion: ev.wall_view ? Math.round(((ev.submit_complete ?? 0) / ev.wall_view) * 1000) / 10 : null,
    coverage: cov,
  };
}

export async function openFlags(db: Db) {
  return db.select().from(t.moderationFlags).where(eq(t.moderationFlags.status, "open")).orderBy(desc(t.moderationFlags.createdAt)).limit(100);
}

export async function resolveFlag(db: Db, id: number, status: "dismissed" | "removed") {
  const [flag] = await db.update(t.moderationFlags).set({ status }).where(eq(t.moderationFlags.id, id)).returning();
  if (flag && status === "removed" && flag.targetType === "profile") await db.delete(t.profiles).where(eq(t.profiles.id, Number(flag.targetId)));
}

export async function pendingNormalizations(db: Db) {
  return db
    .select({ id: t.normalizationQueue.id, kind: t.normalizationQueue.kind, rawText: t.normalizationQueue.rawText, confidence: t.normalizationQueue.confidence, candidates: t.normalizationQueue.candidates, positionId: t.normalizationQueue.positionId })
    .from(t.normalizationQueue)
    .where(eq(t.normalizationQueue.status, "pending"))
    .orderBy(asc(t.normalizationQueue.createdAt))
    .limit(100);
}

/** Approving maps the queued position onto the chosen taxonomy entry; nothing is auto-created. */
export async function resolveNormalization(db: Db, id: number, chosenId: number | null) {
  const [item] = await db.select().from(t.normalizationQueue).where(eq(t.normalizationQueue.id, id));
  if (!item) return;
  if (chosenId && item.positionId) {
    if (item.kind === "org") await db.update(t.positions).set({ orgId: chosenId, orgGroupId: null }).where(eq(t.positions.id, item.positionId));
    if (item.kind === "role") await db.update(t.positions).set({ roleId: chosenId }).where(eq(t.positions.id, item.positionId));
    if (item.kind === "group") await db.update(t.positions).set({ orgGroupId: chosenId }).where(eq(t.positions.id, item.positionId));
  }
  await db.update(t.normalizationQueue).set({ status: chosenId ? "approved" : "rejected", suggestionId: chosenId }).where(eq(t.normalizationQueue.id, id));
}

export async function addOrg(db: Db, input: { name: string; type: string; naics2?: string; aliases?: string[] }) {
  await db.insert(t.orgs).values({ name: input.name.trim(), slug: slugify(input.name), type: input.type as never, naics2: input.naics2 || null, aliases: input.aliases ?? [] });
}

export async function addGroup(db: Db, orgId: number, name: string) {
  await db.insert(t.orgGroups).values({ orgId, name: name.trim(), slug: slugify(name) });
}

export async function addRole(db: Db, input: { name: string; family: string; socCode?: string }) {
  await db.insert(t.roles).values({ name: input.name.trim(), slug: slugify(input.name), family: input.family.trim().toLowerCase(), socCode: input.socCode || null });
}

export async function addTrack(db: Db, input: { name: string; targetFamily?: string }) {
  await db.insert(t.tracks).values({ name: input.name.trim(), slug: slugify(input.name), targetFamily: input.targetFamily?.trim().toLowerCase() || null });
}

export async function taxonomyCounts(db: Db) {
  const [row] = await db
    .select({
      orgs: sql<number>`(select count(*)::int from orgs)`,
      groups: sql<number>`(select count(*)::int from org_groups)`,
      roles: sql<number>`(select count(*)::int from roles)`,
      tracks: sql<number>`(select count(*)::int from tracks)`,
      schools: sql<number>`(select count(*)::int from schools)`,
      pseoFlows: sql<number>`(select count(*)::int from census_pseo_flows)`,
      pseoEarnings: sql<number>`(select count(*)::int from census_pseo_earnings)`,
      j2j: sql<number>`(select count(*)::int from census_j2j_flows)`,
    })
    .from(sql`(select 1) x`);
  return row;
}

export async function sampleCensus(db: Db) {
  return {
    pseo: await db.select().from(t.censusPseoFlows).where(isNotNull(t.censusPseoFlows.y1GradsEmp)).limit(5),
    j2j: await db.select().from(t.censusJ2jFlows).limit(5),
  };
}

export async function orgList(db: Db) {
  return db.select({ id: t.orgs.id, name: t.orgs.name }).from(t.orgs).orderBy(asc(t.orgs.name));
}
