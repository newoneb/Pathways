// Editing your own path (D-053): fix the basics, change years and outcomes, remove anything.
// Every change is scoped to the signed-in person's latest profile, so nobody can touch another record.
// Employers and job titles are not renamed in place: removing a job and adding it again sends the new
// name through the same matching as a new submission.
import { and, eq, inArray } from "drizzle-orm";
import * as t from "../db/schema";
import type { Db } from "./db";
import { latestProfile } from "./profile";
import { PENDING_SLUG } from "./submit";
import { CIP2, DEGREE_LEVELS, GPA_BANDS, OFFER_DECISIONS, OUTCOMES, STAGES } from "./taxonomy";

export type EditResult = { ok: true } | { ok: false; error: string };
const fail = (error: string): EditResult => ({ ok: false, error });
const OK: EditResult = { ok: true };
const isYear = (v: number, max: number) => Number.isInteger(v) && v >= 1960 && v <= max;

/** The signed-in person's path, with names for display. Null if they have none. */
export async function ownPath(db: Db, userId: string) {
  const profile = await latestProfile(db, userId);
  if (!profile) return null;
  const [school] = profile.schoolId ? await db.select({ name: t.schools.name }).from(t.schools).where(eq(t.schools.id, profile.schoolId)) : [];
  const positions = await db
    .select({ id: t.positions.id, org: t.orgs.name, orgSlug: t.orgs.slug, role: t.roles.name, roleSlug: t.roles.slug, start: t.positions.startYear, end: t.positions.endYear })
    .from(t.positions)
    .innerJoin(t.orgs, eq(t.orgs.id, t.positions.orgId))
    .innerJoin(t.roles, eq(t.roles.id, t.positions.roleId))
    .where(eq(t.positions.profileId, profile.id))
    .orderBy(t.positions.startYear, t.positions.id);
  // Names still being matched show what the person typed.
  const queued = positions.length
    ? await db.select({ positionId: t.normalizationQueue.positionId, kind: t.normalizationQueue.kind, raw: t.normalizationQueue.rawText }).from(t.normalizationQueue).where(inArray(t.normalizationQueue.positionId, positions.map((p) => p.id)))
    : [];
  const typed = (positionId: number, kind: string) => queued.find((q) => q.positionId === positionId && q.kind === kind)?.raw;
  const attempts = await db
    .select({ id: t.attempts.id, track: t.tracks.name, cycle: t.attempts.cycleYear, stage: t.attempts.stageReached, outcome: t.attempts.outcome })
    .from(t.attempts)
    .innerJoin(t.tracks, eq(t.tracks.id, t.attempts.trackId))
    .where(eq(t.attempts.profileId, profile.id))
    .orderBy(t.attempts.cycleYear, t.attempts.id);
  const offers = await db
    .select({ id: t.offers.id, org: t.orgs.name, cycle: t.offers.cycleYear, decision: t.offers.decision })
    .from(t.offers)
    .innerJoin(t.orgs, eq(t.orgs.id, t.offers.orgId))
    .where(eq(t.offers.profileId, profile.id))
    .orderBy(t.offers.cycleYear, t.offers.id);
  const intents = await db
    .select({ id: t.intentions.id, track: t.tracks.name, kind: t.intentions.kind })
    .from(t.intentions)
    .innerJoin(t.tracks, eq(t.tracks.id, t.intentions.trackId))
    .where(eq(t.intentions.profileId, profile.id));
  return {
    profile: { id: profile.id, schoolId: profile.schoolId, school: school?.name ?? null, gradYear: profile.gradYear, degreeLevel: profile.degreeLevel, majorCip2: profile.majorCip2, gpaBand: profile.gpaBand },
    positions: positions.map((p) => ({
      id: p.id, start: p.start, end: p.end,
      org: p.orgSlug === PENDING_SLUG ? (typed(p.id, "org") ?? "Employer being matched") : p.org,
      role: p.roleSlug === PENDING_SLUG ? (typed(p.id, "role") ?? "Role being matched") : p.role,
      pending: p.orgSlug === PENDING_SLUG || p.roleSlug === PENDING_SLUG,
    })),
    attempts,
    offers,
    intents,
  };
}

async function ownProfileId(db: Db, userId: string): Promise<number | null> {
  return (await latestProfile(db, userId))?.id ?? null;
}
const touch = (db: Db, profileId: number) => db.update(t.profiles).set({ updatedAt: new Date() }).where(eq(t.profiles.id, profileId));

export async function updateBasics(db: Db, userId: string, f: { schoolId: number | null; keepSchool: boolean; gradYear: number; degreeLevel: string; majorCip2: string; gpaBand: string }, now = new Date()): Promise<EditResult> {
  const profileId = await ownProfileId(db, userId);
  if (!profileId) return fail("Add your path first.");
  if (!isYear(f.gradYear, now.getUTCFullYear() + 6)) return fail("Graduation year looks wrong.");
  if (!(DEGREE_LEVELS as readonly string[]).includes(f.degreeLevel)) return fail("Pick a degree.");
  if (!CIP2[f.majorCip2]) return fail("Pick a major.");
  // Your own GPA is always a band you choose (D-052 applies only to records an admin enters).
  if (!(GPA_BANDS as readonly string[]).includes(f.gpaBand)) return fail("Pick a GPA band.");
  const set: Partial<typeof t.profiles.$inferInsert> = { gradYear: f.gradYear, degreeLevel: f.degreeLevel as never, majorCip2: f.majorCip2, gpaBand: f.gpaBand as never, updatedAt: now };
  if (!f.keepSchool) {
    if (f.schoolId !== null) {
      const [s] = await db.select({ id: t.schools.id }).from(t.schools).where(eq(t.schools.id, f.schoolId));
      if (!s) return fail("Pick your school from the list.");
    }
    set.schoolId = f.schoolId;
  }
  await db.update(t.profiles).set(set).where(eq(t.profiles.id, profileId));
  return OK;
}

export async function updateJobYears(db: Db, userId: string, positionId: number, start: number, end: number | null, now = new Date()): Promise<EditResult> {
  const profileId = await ownProfileId(db, userId);
  if (!profileId) return fail("Add your path first.");
  const max = now.getUTCFullYear() + 2;
  if (!isYear(start, max)) return fail("Start year looks wrong.");
  if (end !== null && (!isYear(end, max) || end < start)) return fail("End year looks wrong: leave it blank if you're still there.");
  const done = await db.update(t.positions).set({ startYear: start, endYear: end }).where(and(eq(t.positions.id, positionId), eq(t.positions.profileId, profileId))).returning({ id: t.positions.id });
  if (!done.length) return fail("That job isn't on your path.");
  await touch(db, profileId);
  return OK;
}

export async function updateAttempt(db: Db, userId: string, attemptId: number, f: { cycleYear: number; stage: string; outcome: string }, now = new Date()): Promise<EditResult> {
  const profileId = await ownProfileId(db, userId);
  if (!profileId) return fail("Add your path first.");
  if (!isYear(f.cycleYear, now.getUTCFullYear() + 1)) return fail("Recruiting year looks wrong.");
  if (!(STAGES as readonly string[]).includes(f.stage)) return fail("Pick how far you got.");
  if (!(OUTCOMES as readonly string[]).includes(f.outcome)) return fail("Pick how it turned out.");
  // An accepted or declined offer means you reached the offer stage.
  if ((f.outcome === "offer_accepted" || f.outcome === "offer_declined") && f.stage !== "offer") return fail("If you got an offer, set how far you got to \"Got an offer\".");
  if (f.stage === "offer" && f.outcome === "no_offer") return fail("\"Got an offer\" and \"No offer\" don't go together: pick one.");
  try {
    const done = await db
      .update(t.attempts)
      .set({ cycleYear: f.cycleYear, stageReached: f.stage as never, outcome: f.outcome as never })
      .where(and(eq(t.attempts.id, attemptId), eq(t.attempts.profileId, profileId)))
      .returning({ id: t.attempts.id });
    if (!done.length) return fail("That attempt isn't on your path.");
  } catch {
    return fail("You already have an attempt for that goal in that year.");
  }
  await touch(db, profileId);
  return OK;
}

export async function updateOfferDecision(db: Db, userId: string, offerId: number, decision: string): Promise<EditResult> {
  const profileId = await ownProfileId(db, userId);
  if (!profileId) return fail("Add your path first.");
  if (!(OFFER_DECISIONS as readonly string[]).includes(decision)) return fail("Pick what you decided.");
  const done = await db.update(t.offers).set({ decision: decision as never }).where(and(eq(t.offers.id, offerId), eq(t.offers.profileId, profileId))).returning({ id: t.offers.id });
  if (!done.length) return fail("That offer isn't on your path.");
  await touch(db, profileId);
  return OK;
}

const REMOVABLE = { position: t.positions, attempt: t.attempts, offer: t.offers, intention: t.intentions } as const;
export type Removable = keyof typeof REMOVABLE;
export const isRemovable = (k: string): k is Removable => k in REMOVABLE;

/** Removes one item from your own path. A job's linked check-ins and "what you did next" links are cleared by the database. */
export async function removeFromPath(db: Db, userId: string, kind: Removable, rowId: number): Promise<EditResult> {
  const profileId = await ownProfileId(db, userId);
  if (!profileId) return fail("Add your path first.");
  const table = REMOVABLE[kind];
  const done = await db.delete(table).where(and(eq(table.id, rowId), eq(table.profileId, profileId))).returning({ id: table.id });
  if (!done.length) return fail("That isn't on your path.");
  await touch(db, profileId);
  return OK;
}
