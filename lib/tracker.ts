// Recruiting tracker (brief §3): a person's own applications, conversations and offers (owner-only, exact
// dates), plus benchmarks against people who tracked the same goal (anonymous snapshot, K_MIN people).
import { and, asc, desc, eq } from "drizzle-orm";
import * as t from "../db/schema";
import { findOrAddOrg } from "./auto-match";
import { type Cohort, type Person, distOf } from "./cohort";
import type { Db } from "./db";
import { AUTO_ACCEPT, normalizeName } from "./normalize";
import { K_MIN, bandCount, sharePct, type CountBand, type SafeDistribution } from "./privacy";
import { APP_STAGES, STAGE_RANK, type AppStage } from "./taxonomy";

export const today = () => new Date().toISOString().slice(0, 10);
const isDate = (v: unknown): v is string => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v));
const isStage = (v: unknown): v is AppStage => APP_STAGES.includes(v as AppStage);

export async function listApps(db: Db, userId: string) {
  return db
    .select({
      id: t.applications.id, orgName: t.applications.orgName, orgId: t.applications.orgId, trackId: t.applications.trackId, track: t.tracks.name,
      cycleYear: t.applications.cycleYear, stage: t.applications.stage, referral: t.applications.referral, appliedOn: t.applications.appliedOn,
      stageOn: t.applications.stageOn, note: t.applications.note, updatedAt: t.applications.updatedAt,
    })
    .from(t.applications)
    .leftJoin(t.tracks, eq(t.tracks.id, t.applications.trackId))
    .where(eq(t.applications.userId, userId))
    .orderBy(desc(t.applications.updatedAt));
}
export type AppRow = Awaited<ReturnType<typeof listApps>>[number];

export async function addApp(db: Db, userId: string, input: { orgId?: number | null; orgName: string; trackId?: number | null; cycleYear: number; stage?: string; on?: string; referral?: boolean }) {
  const orgName = input.orgName.trim().slice(0, 120);
  if (!orgName) throw new Error("Add the firm.");
  const stage: AppStage = isStage(input.stage) ? input.stage : "applied";
  const on = isDate(input.on) ? input.on : today();
  let orgId = input.orgId ?? null;
  if (orgId) {
    const [o] = await db.select({ id: t.orgs.id }).from(t.orgs).where(eq(t.orgs.id, orgId));
    if (!o) orgId = null;
  }
  // A typed firm is matched or added (D-055), so it counts on the live board.
  if (!orgId) {
    const r = await normalizeName(db, "org", orgName);
    orgId = r.id && r.confidence >= AUTO_ACCEPT ? r.id : await findOrAddOrg(db, orgName, null);
  }
  const [row] = await db
    .insert(t.applications)
    .values({ userId, orgId, orgName, trackId: input.trackId ?? null, cycleYear: input.cycleYear, stage, referral: Boolean(input.referral), appliedOn: STAGE_RANK[stage] >= STAGE_RANK.applied || stage === "rejected" ? on : null, stageOn: on })
    .returning({ id: t.applications.id });
  await db.insert(t.applicationEvents).values({ applicationId: row.id, stage, occurredOn: on });
  return row.id;
}

/** Moves an application to a stage (one tap in the UI). Records the stage history for timelines. */
export async function setStage(db: Db, userId: string, id: number, stage: string, on?: string) {
  if (!isStage(stage)) throw new Error("Unknown stage");
  const date = isDate(on) ? on : today();
  const [app] = await db.select({ id: t.applications.id, appliedOn: t.applications.appliedOn }).from(t.applications).where(and(eq(t.applications.id, id), eq(t.applications.userId, userId)));
  if (!app) throw new Error("Not found");
  await db.update(t.applications).set({ stage, stageOn: date, updatedAt: new Date(), ...(stage === "applied" && !app.appliedOn ? { appliedOn: date } : {}) }).where(eq(t.applications.id, id));
  await db.insert(t.applicationEvents).values({ applicationId: id, stage, occurredOn: date });
}

export async function updateApp(db: Db, userId: string, id: number, f: { referral?: boolean; note?: string; trackId?: number | null }) {
  const set: Partial<typeof t.applications.$inferInsert> = { updatedAt: new Date() };
  if (typeof f.referral === "boolean") set.referral = f.referral;
  if (typeof f.note === "string") set.note = f.note.slice(0, 500);
  if (f.trackId !== undefined) set.trackId = f.trackId;
  await db.update(t.applications).set(set).where(and(eq(t.applications.id, id), eq(t.applications.userId, userId)));
}

export async function deleteApp(db: Db, userId: string, id: number) {
  await db.delete(t.applications).where(and(eq(t.applications.id, id), eq(t.applications.userId, userId)));
}

export async function listConversations(db: Db, userId: string) {
  return db.select().from(t.conversations).where(eq(t.conversations.userId, userId)).orderBy(desc(t.conversations.occurredOn), desc(t.conversations.id));
}
export async function addConversation(db: Db, userId: string, input: { orgId?: number | null; orgName?: string; kind: string; on?: string; ledToReferral?: boolean; applicationId?: number | null }) {
  const kind = ["coffee_chat", "call", "event", "info_session"].includes(input.kind) ? input.kind : "coffee_chat";
  let applicationId = input.applicationId ?? null;
  if (applicationId) {
    const [a] = await db.select({ id: t.applications.id }).from(t.applications).where(and(eq(t.applications.id, applicationId), eq(t.applications.userId, userId)));
    if (!a) applicationId = null;
  }
  await db.insert(t.conversations).values({ userId, orgId: input.orgId ?? null, orgName: input.orgName?.trim().slice(0, 120) || null, kind, occurredOn: isDate(input.on) ? input.on : today(), ledToReferral: Boolean(input.ledToReferral), applicationId });
  if (applicationId && input.ledToReferral) await db.update(t.applications).set({ referral: true, updatedAt: new Date() }).where(eq(t.applications.id, applicationId));
}
export async function deleteConversation(db: Db, userId: string, id: number) {
  await db.delete(t.conversations).where(and(eq(t.conversations.id, id), eq(t.conversations.userId, userId)));
}

/** The signed-in person's latest profile (their contributed path), if any. */
export async function profileOf(db: Db, userId: string) {
  const [p] = await db.select().from(t.profiles).where(eq(t.profiles.userId, userId)).orderBy(desc(t.profiles.id)).limit(1);
  return p ?? null;
}

/** Records an offer decision from the tracker into the shared (anonymous, aggregated) offers data. */
export async function recordOffer(db: Db, userId: string, applicationId: number, f: { decision: string; reasons: string[]; compBand?: string | null }) {
  const profile = await profileOf(db, userId);
  if (!profile) throw new Error("Add your background first");
  const [app] = await db.select().from(t.applications).where(and(eq(t.applications.id, applicationId), eq(t.applications.userId, userId)));
  if (!app || !app.orgId) throw new Error("Pick the firm from the list to record an offer");
  const [existing] = await db.select({ id: t.offers.id }).from(t.offers).where(eq(t.offers.applicationId, applicationId));
  const values = { profileId: profile.id, applicationId, orgId: app.orgId, orgGroupId: app.orgGroupId, roleId: app.roleId, trackId: app.trackId, cycleYear: app.cycleYear, decision: f.decision as never, reasons: f.reasons.slice(0, 3), compBand: f.compBand ?? null, decidedMonth: today().slice(0, 7) };
  if (existing) await db.update(t.offers).set(values).where(eq(t.offers.id, existing.id));
  else await db.insert(t.offers).values(values);
  const stage = f.decision === "accepted" ? "accepted" : f.decision === "declined" || f.decision === "reneged" ? "declined" : "offer";
  if (stage !== app.stage) await setStage(db, userId, applicationId, stage);
}

export async function eventsFor(db: Db, userId: string) {
  return db
    .select({ applicationId: t.applicationEvents.applicationId, stage: t.applicationEvents.stage, on: t.applicationEvents.occurredOn })
    .from(t.applicationEvents)
    .innerJoin(t.applications, eq(t.applications.id, t.applicationEvents.applicationId))
    .where(eq(t.applications.userId, userId))
    .orderBy(asc(t.applicationEvents.occurredOn));
}

// ---------- Personal funnel ----------
export type Funnel = { applied: number; tests: number; firstRounds: number; finals: number; offers: number; rejected: number; open: number; referrals: number };
export function funnel(apps: { stage: string; referral: boolean }[], events: { applicationId: number; stage: string }[], ids: number[]): Funnel {
  const reached = new Map<number, Set<string>>();
  for (const e of events) if (ids.includes(e.applicationId)) (reached.get(e.applicationId) ?? reached.set(e.applicationId, new Set()).get(e.applicationId)!).add(e.stage);
  const got = (id: number, min: number) => [...(reached.get(id) ?? [])].some((s) => STAGE_RANK[s as AppStage] >= min);
  return {
    applied: ids.filter((id) => got(id, STAGE_RANK.applied) || [...(reached.get(id) ?? [])].includes("rejected")).length,
    tests: ids.filter((id) => got(id, STAGE_RANK.online_test)).length,
    firstRounds: ids.filter((id) => got(id, STAGE_RANK.first_round)).length,
    finals: ids.filter((id) => got(id, STAGE_RANK.final_round)).length,
    offers: ids.filter((id) => got(id, STAGE_RANK.offer)).length,
    rejected: apps.filter((a) => a.stage === "rejected").length,
    open: apps.filter((a) => ["interested", "networking", "applied", "online_test", "first_round", "final_round", "offer"].includes(a.stage)).length,
    referrals: apps.filter((a) => a.referral).length,
  };
}

// ---------- Cohort benchmarks ----------
export type Bench = { status: "suppressed" } | {
  status: "ok"; band: CountBand;
  appsPerPerson: number; // median
  interviewRate: number; // median share of applications that reached a first round, %
  finalToOffer: number | null; // median share of finals that became offers, %
  conversationsPerApp: number | null;
  referralShare: number; // % of applications with a referral
  referralInterview: { with: number; without: number } | null;
  months: SafeDistribution;
};
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const med = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  return s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2;
};

/** People who tracked applications for this goal (verified only), optionally at similar schools. */
export function benchmark(cohort: Cohort, trackId: number, schoolTier: number | null): Bench & { scope: string } {
  const has = (p: Person) => p.verified && p.facts.apps.some((a) => a.trackId === trackId);
  let people = cohort.people.filter((p) => has(p) && schoolTier !== null && p.schoolTier === schoolTier);
  let scope = "people at similar schools who went for the same goal";
  if (people.length < K_MIN) {
    people = cohort.people.filter(has);
    scope = "people who went for the same goal";
  }
  if (people.length < K_MIN) return { status: "suppressed", scope };
  const appsOf = (p: Person) => p.facts.apps.filter((a) => a.trackId === trackId);
  const rate = (xs: { reached: string[] }[], min: number) => xs.filter((a) => a.reached.some((s) => STAGE_RANK[s as AppStage] >= min)).length;
  const perPerson = people.map((p) => {
    const apps = appsOf(p);
    const finals = rate(apps, STAGE_RANK.final_round);
    return { n: apps.length, interview: rate(apps, STAGE_RANK.first_round) / apps.length, finalToOffer: finals ? rate(apps, STAGE_RANK.offer) / finals : null, conv: apps.reduce((s, a) => s + a.conversations, 0) / apps.length };
  });
  const allApps = people.flatMap(appsOf);
  const withRef = people.filter((p) => appsOf(p).some((a) => a.referral));
  const refApps = allApps.filter((a) => a.referral);
  const noRefApps = allApps.filter((a) => !a.referral);
  const finalsKnown = perPerson.filter((x) => x.finalToOffer !== null);
  const pct = (x: number) => sharePct(x);
  return {
    status: "ok",
    scope,
    band: bandCount(people.length),
    appsPerPerson: Math.round(med(perPerson.map((x) => x.n))),
    interviewRate: pct(med(perPerson.map((x) => x.interview))),
    finalToOffer: finalsKnown.length >= K_MIN ? pct(med(finalsKnown.map((x) => x.finalToOffer!))) : null,
    conversationsPerApp: Math.round(med(perPerson.map((x) => x.conv)) * 10) / 10,
    referralShare: pct(refApps.length / allApps.length),
    referralInterview:
      withRef.length >= K_MIN && people.length - withRef.length >= K_MIN && refApps.length && noRefApps.length
        ? { with: pct(rate(refApps, STAGE_RANK.first_round) / refApps.length), without: pct(rate(noRefApps, STAGE_RANK.first_round) / noRefApps.length) }
        : null,
    months: distOf(people, (p) => appsOf(p).map((a) => (a.month ? MONTHS[Number(a.month.slice(5, 7)) - 1] : null))),
  };
}

export type Insight = { kind: "data" | "guide"; title: string; body: string };
/** Evidence-based bottleneck hints: compares the person's own funnel to the benchmark when there is one. */
export function insights(f: Funnel, convs: number, b: Bench): Insight[] {
  const out: Insight[] = [];
  const myInterview = f.applied ? Math.round((f.firstRounds / f.applied) * 100) : null;
  if (b.status === "ok") {
    if (f.applied >= 8 && myInterview !== null && myInterview < b.interviewRate * 0.6) {
      out.push({ kind: "data", title: "Few applications are turning into interviews", body: `${myInterview}% of your applications reached a first round. For comparable people the median was ${b.interviewRate}%. The screen (résumé, online tests, referrals) is the likely bottleneck.${b.referralInterview ? ` Applications with a referral reached a first round ${b.referralInterview.with}% of the time, against ${b.referralInterview.without}% without.` : ""}` });
    }
    if (f.finals >= 3 && f.offers === 0 && b.finalToOffer !== null) {
      out.push({ kind: "data", title: "Final rounds aren't converting yet", body: `You've reached ${f.finals} final rounds without an offer. For comparable people, about ${b.finalToOffer}% of final rounds became offers, so this is worth focused interview practice.` });
    }
    if (f.applied >= 5 && b.conversationsPerApp !== null && convs / Math.max(1, f.applied) < b.conversationsPerApp * 0.5) {
      out.push({ kind: "data", title: "Less networking than people who got through", body: `You've logged ${convs} conversations for ${f.applied} applications. Comparable people logged about ${b.conversationsPerApp} per application.` });
    }
    if (f.applied > 0 && f.applied < b.appsPerPerson * 0.4) {
      out.push({ kind: "data", title: "A small list so far", body: `Comparable people sent a median of ${b.appsPerPerson} applications for this goal. You've sent ${f.applied}.` });
    }
  }
  if (!out.length && f.applied >= 1 && b.status !== "ok") {
    out.push({ kind: "guide", title: "Track every stage, including rejections", body: "Benchmarks appear once at least five people at your stage have tracked the same goal. Rejections matter as much as offers: they show where a funnel narrows." });
  }
  return out;
}

export const nextStage = (stage: AppStage): AppStage | null =>
  ({ interested: "applied", networking: "applied", applied: "first_round", online_test: "first_round", first_round: "final_round", final_round: "offer", offer: "accepted" } as Partial<Record<AppStage, AppStage>>)[stage] ?? null;

/** Firms the person already tracks this cycle (for the board's "Tracking ✓"). */
export async function trackedOrgIds(db: Db, userId: string, cycle: number): Promise<Set<number>> {
  const rows = await db.select({ orgId: t.applications.orgId }).from(t.applications).where(and(eq(t.applications.userId, userId), eq(t.applications.cycleYear, cycle)));
  return new Set(rows.map((r) => r.orgId).filter((x): x is number => x !== null));
}
