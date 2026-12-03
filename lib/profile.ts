// A signed-in person's own profile: a quick start for tracker users, confirming a submission as theirs,
// reminders, and their personal invite code.
import { and, desc, eq, isNull, ne } from "drizzle-orm";
import * as t from "../db/schema";
import type { Db } from "./db";
import { CIP2, DEGREE_LEVELS, GPA_BANDS } from "./taxonomy";

export async function latestProfile(db: Db, userId: string) {
  const [p] = await db.select().from(t.profiles).where(eq(t.profiles.userId, userId)).orderBy(desc(t.profiles.id)).limit(1);
  return p ?? null;
}

/** Background only (school, class, major, GPA band), so a tracker user can be benchmarked and counted. */
export async function createBasicProfile(db: Db, userId: string, f: { schoolId: number | null; gradYear: number; degreeLevel: string; majorCip2: string; gpaBand: string; attestAdult: boolean }, now = new Date()) {
  if (!f.attestAdult) throw new Error("Contributing requires being 18+ or enrolled in college.");
  if (!Number.isInteger(f.gradYear) || f.gradYear < 1960 || f.gradYear > now.getFullYear() + 6) throw new Error("Graduation year looks wrong.");
  if (!CIP2[f.majorCip2]) throw new Error("Type your major (for example economics), then pick from the list if it isn't recognised.");
  if (!(GPA_BANDS as readonly string[]).includes(f.gpaBand)) throw new Error("Pick your GPA band.");
  if (!(DEGREE_LEVELS as readonly string[]).includes(f.degreeLevel)) throw new Error("Pick your degree.");
  const [user] = await db.select({ verifiedAt: t.users.verifiedAt }).from(t.users).where(eq(t.users.id, userId));
  const [p] = await db
    .insert(t.profiles)
    .values({ userId, schoolId: f.schoolId, gradYear: f.gradYear, degreeLevel: f.degreeLevel as never, majorCip2: f.majorCip2, gpaBand: f.gpaBand as never, verifiedAt: user?.verifiedAt ? now : null })
    .returning({ id: t.profiles.id });
  await db.update(t.users).set({ attested13PlusAt: now, attestedAdultOrEnrolledAt: now }).where(eq(t.users.id, userId));
  await db.insert(t.consents).values({ userId, profileId: p.id, kind: "contribute", method: "web_form", grantedAt: now });
  return p.id;
}

/**
 * A signed-in person (who proved they own the email) confirms an unverified submission is theirs (D-047).
 * Same effect as clicking the emailed link (D-014): it becomes their one path and other copies go.
 */
export async function confirmOwnProfile(db: Db, userId: string, profileId: number, now = new Date()) {
  const [p] = await db.select({ id: t.profiles.id }).from(t.profiles).where(and(eq(t.profiles.id, profileId), eq(t.profiles.userId, userId), isNull(t.profiles.verifiedAt)));
  if (!p) return false;
  await db.update(t.profiles).set({ verifiedAt: now }).where(eq(t.profiles.id, profileId));
  await db.delete(t.profiles).where(and(eq(t.profiles.userId, userId), ne(t.profiles.id, profileId)));
  return true;
}

export async function setReminders(db: Db, userId: string, on: boolean, now = new Date()) {
  await db.update(t.users).set({ remindersOptIn: on }).where(eq(t.users.id, userId));
  if (on) await db.insert(t.consents).values({ userId, kind: "reminders", method: "web_form", grantedAt: now });
  else await db.update(t.consents).set({ revokedAt: now }).where(and(eq(t.consents.userId, userId), eq(t.consents.kind, "reminders"), isNull(t.consents.revokedAt)));
}

/** A short, random personal invite code. It only attributes sign-ups in aggregate; it is never shown publicly. */
export async function inviteCode(db: Db, userId: string): Promise<string> {
  const [u] = await db.select({ code: t.users.inviteCode }).from(t.users).where(eq(t.users.id, userId));
  if (u?.code) return u.code;
  const code = crypto.randomUUID().replace(/-/g, "").slice(0, 8);
  await db.update(t.users).set({ inviteCode: code }).where(eq(t.users.id, userId));
  return code;
}

export async function pathSummary(db: Db, profileId: number) {
  const count = async (table: typeof t.positions | typeof t.attempts | typeof t.offers | typeof t.checkins) => (await db.select({ id: table.id }).from(table).where(eq(table.profileId, profileId))).length;
  return { positions: await count(t.positions), attempts: await count(t.attempts), offers: await count(t.offers), checkins: await count(t.checkins) };
}

export async function remindersOn(db: Db, userId: string): Promise<boolean> {
  const [u] = await db.select({ on: t.users.remindersOptIn }).from(t.users).where(eq(t.users.id, userId));
  return Boolean(u?.on);
}

// ---------- Saved links (comparisons, reports) ----------
export const SAVED_KINDS = ["twins", "compare", "plan_b"];
export async function savedLinksOf(db: Db, userId: string) {
  return db.select().from(t.savedLinks).where(eq(t.savedLinks.userId, userId)).orderBy(desc(t.savedLinks.createdAt));
}
/** Only site-relative paths, so a saved link can never point elsewhere. */
export async function saveLink(db: Db, userId: string, kind: string, title: string, path: string): Promise<boolean> {
  if (!SAVED_KINDS.includes(kind) || !/^\/[a-z-]+(\?[^\s<>"]*)?$/i.test(path) || path.length > 600) return false;
  const existing = await db.select({ id: t.savedLinks.id }).from(t.savedLinks).where(and(eq(t.savedLinks.userId, userId), eq(t.savedLinks.path, path)));
  if (!existing.length) await db.insert(t.savedLinks).values({ userId, kind, title: title.slice(0, 140) || "Saved link", path });
  return true;
}
export async function deleteSavedLink(db: Db, userId: string, id: number) {
  await db.delete(t.savedLinks).where(and(eq(t.savedLinks.userId, userId), eq(t.savedLinks.id, id)));
}

/** A person's own positions, for choosing which job a check-in is about. */
export async function ownPositions(db: Db, profileId: number) {
  return db
    .select({ id: t.positions.id, org: t.orgs.name, role: t.roles.name, start: t.positions.startYear })
    .from(t.positions)
    .innerJoin(t.orgs, eq(t.orgs.id, t.positions.orgId))
    .innerJoin(t.roles, eq(t.roles.id, t.positions.roleId))
    .where(eq(t.positions.profileId, profileId));
}
