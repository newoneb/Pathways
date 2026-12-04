// Club placement pages (D-058). A club leader creates the club and shares an invite link; members join
// (signed in) and their paths roll up into the club's page with the same rules as everything else: five or
// more verified people per figure, no names, no list of members. Membership itself is never shown.
// People can also add clubs from their path, and imported profiles bring their clubs along (D-070).
import { randomBytes } from "node:crypto";
import { and, count, desc, eq, ilike, isNull } from "drizzle-orm";
import * as t from "../db/schema";
import { groupReport } from "./campus";
import type { Cohort } from "./cohort";
import type { Db } from "./db";
import { K_MIN, bandCount, type CountBand } from "./privacy";
import { slugify } from "./slug";

export const CLUB_COOKIE = "exits_club";
const code = () => randomBytes(6).toString("base64url").toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 8).padEnd(8, "x");

/**
 * What makes two club names the same club: case, punctuation and filler words don't count, so
 * "TAMID Group", "Tamid" and "TAMID at UChicago" are one club (D-069).
 */
export function clubKey(name: string, schoolName = ""): string {
  const school = new Set(schoolName.toLowerCase().replace(/[^a-z0-9 ]+/g, " ").split(/\s+/).filter((w) => w.length > 2));
  return name
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9 ]+/g, " ")
    .split(/\s+/)
    .filter((w) => w && !school.has(w) && !["the", "a", "an", "of", "at", "and", "club", "society", "association", "group", "org", "organization", "chapter", "team", "uchicago", "university", "college"].includes(w))
    .join(" ");
}

/** Clubs whose name contains what was typed, the chosen school's first. */
export async function searchClubs(db: Db, q: string, schoolId: number | null, limit = 8) {
  const clean = q.trim().replace(/[%_\\]/g, "").slice(0, 60);
  if (clean.length < 2) return [];
  const rows = await db
    .select({ id: t.clubs.id, name: t.clubs.name, slug: t.clubs.slug, schoolId: t.clubs.schoolId, school: t.schools.name })
    .from(t.clubs)
    .leftJoin(t.schools, eq(t.schools.id, t.clubs.schoolId))
    .where(ilike(t.clubs.name, `%${clean}%`))
    .limit(50);
  return rows.sort((a, b) => Number(b.schoolId === schoolId) - Number(a.schoolId === schoolId) || a.name.length - b.name.length).slice(0, limit);
}

/** "Tamid Group at the University of Chicago" → "TAMID Group": a club page shows the school separately (D-070). */
export function cleanClubName(raw: string): string {
  let n = raw.replace(/[\u200b\u200e\u200f]/g, "").replace(/\s+/g, " ").trim().slice(0, 120);
  // A trailing "at <school>" or "- <school>" only repeats the school.
  n = n.replace(/\s+(at|@|[-–,])\s+(the\s+)?[^,]*(universit|college|institute of technology|\but\b|\buc\b)[^,]*$/i, "");
  n = n.replace(/\btamid\b/gi, "TAMID").replace(/\buchicago\b/gi, "UChicago").replace(/\(([A-Za-z]{2,6})\)/g, (_, w: string) => `(${w.toUpperCase()})`);
  return n.trim().slice(0, 80);
}

type ClubRef = { id: number; name: string; slug: string };

async function schoolNameOf(db: Db, schoolId: number | null): Promise<string | null> {
  if (!schoolId) return "";
  const [s] = await db.select({ name: t.schools.name }).from(t.schools).where(eq(t.schools.id, schoolId));
  return s ? s.name : null;
}

/** The club already on Exits under this name at this school, if any: case, filler words and the school's own name don't count. */
export async function matchClub(db: Db, name: string, schoolId: number | null): Promise<ClubRef | null> {
  const schoolName = (await schoolNameOf(db, schoolId)) ?? "";
  const key = clubKey(name, schoolName);
  if (!key) return null;
  const sameSchool = await db.select({ id: t.clubs.id, name: t.clubs.name, slug: t.clubs.slug }).from(t.clubs).where(schoolId ? eq(t.clubs.schoolId, schoolId) : isNull(t.clubs.schoolId));
  return sameSchool.find((c) => clubKey(c.name, schoolName) === key) ?? null;
}

async function insertClub(db: Db, name: string, schoolId: number | null, schoolName: string, createdBy: string | null): Promise<ClubRef | null> {
  const base = slugify(schoolName ? `${name} ${schoolName}` : name).slice(0, 70) || "club";
  for (let i = 0; i < 20; i++) {
    const slug = i ? `${base}-${i + 1}` : base;
    const [row] = await db.insert(t.clubs).values({ name, slug, schoolId, inviteCode: code(), createdBy }).onConflictDoNothing().returning({ id: t.clubs.id, name: t.clubs.name, slug: t.clubs.slug });
    if (row) return row;
  }
  return null;
}

export async function createClub(db: Db, userId: string, name: string, schoolId: number | null): Promise<{ ok: true; slug: string } | { ok: false; error: string; existing?: string }> {
  const clean = name.trim().replace(/\s+/g, " ").slice(0, 80);
  if (clean.length < 2) return { ok: false, error: "Add the club's name." };
  const [mine] = await db.select({ n: count() }).from(t.clubs).where(eq(t.clubs.createdBy, userId));
  if (Number(mine.n) >= 5) return { ok: false, error: "You've created five clubs already." };
  const schoolName = await schoolNameOf(db, schoolId);
  if (schoolName === null) return { ok: false, error: "Pick your school from the list." };
  // One page per club: the same name at the same school is the existing club, not a new one.
  const dupe = await matchClub(db, clean, schoolId);
  if (dupe) return { ok: false, error: `${dupe.name} already has a page. Add it to your path to join it.`, existing: dupe.slug };
  const row = await insertClub(db, clean, schoolId, schoolName, userId);
  if (!row) return { ok: false, error: "Couldn't create the club. Try a different name." };
  await db.insert(t.clubMembers).values({ clubId: row.id, userId }).onConflictDoNothing();
  return { ok: true, slug: row.slug };
}

export const MAX_CLUBS = 20;

/**
 * Adds a club to someone's path (D-070): a club picked from the list, or a typed name, which joins the
 * club already on Exits under that name at their school or else starts its page. `createdBy` is the
 * person when they add it themselves (five new pages each, like /clubs/new) and null for an admin import.
 */
export async function addClubToPath(
  db: Db,
  userId: string,
  pick: { clubId?: number | null; name?: string | null; schoolId: number | null },
  opts: { createdBy: string | null },
): Promise<{ ok: true; club: ClubRef; created: boolean } | { ok: false; error: string }> {
  const [mine] = await db.select({ n: count() }).from(t.clubMembers).where(eq(t.clubMembers.userId, userId));
  if (Number(mine.n) >= MAX_CLUBS) return { ok: false, error: `That's ${MAX_CLUBS} clubs already: remove one first.` };
  let club: ClubRef | null = null;
  let created = false;
  if (pick.clubId) {
    [club] = await db.select({ id: t.clubs.id, name: t.clubs.name, slug: t.clubs.slug }).from(t.clubs).where(eq(t.clubs.id, pick.clubId));
    if (!club) return { ok: false, error: "That club isn't on Aheadways any more." };
  } else {
    const name = cleanClubName(pick.name ?? "");
    if (name.length < 2) return { ok: false, error: "Add the club's name." };
    const schoolName = await schoolNameOf(db, pick.schoolId);
    if (schoolName === null) return { ok: false, error: "Pick your school first." };
    club = await matchClub(db, name, pick.schoolId);
    if (!club) {
      if (opts.createdBy) {
        const [made] = await db.select({ n: count() }).from(t.clubs).where(eq(t.clubs.createdBy, opts.createdBy));
        if (Number(made.n) >= 5) return { ok: false, error: "You've started five club pages already: pick your club from the list." };
      }
      club = await insertClub(db, name, pick.schoolId, schoolName, opts.createdBy);
      if (!club) return { ok: false, error: "Couldn't add that club. Try a different name." };
      created = true;
    }
  }
  await db.insert(t.clubMembers).values({ clubId: club.id, userId }).onConflictDoNothing();
  return { ok: true, club, created };
}

/** Adds a club from the person's own path page: a new name goes under the school on their latest path. */
export async function addOwnClub(db: Db, userId: string, pick: { clubId: number | null; name: string }) {
  const [p] = await db.select({ schoolId: t.profiles.schoolId }).from(t.profiles).where(eq(t.profiles.userId, userId)).orderBy(desc(t.profiles.createdAt)).limit(1);
  return addClubToPath(db, userId, { ...pick, schoolId: p?.schoolId ?? null }, { createdBy: userId });
}

export async function clubByCode(db: Db, inviteCode: string) {
  if (!/^[a-z0-9]{6,12}$/.test(inviteCode)) return null;
  const [c] = await db.select().from(t.clubs).where(eq(t.clubs.inviteCode, inviteCode));
  return c ?? null;
}
export async function clubBySlug(db: Db, slug: string) {
  const [c] = await db.select({ id: t.clubs.id, name: t.clubs.name, slug: t.clubs.slug, schoolId: t.clubs.schoolId, inviteCode: t.clubs.inviteCode, createdBy: t.clubs.createdBy, school: t.schools.name, schoolSlug: t.schools.slug }).from(t.clubs).leftJoin(t.schools, eq(t.schools.id, t.clubs.schoolId)).where(eq(t.clubs.slug, slug));
  return c ?? null;
}

export async function joinClub(db: Db, userId: string, inviteCode: string): Promise<{ slug: string; name: string } | null> {
  const c = await clubByCode(db, inviteCode);
  if (!c) return null;
  await db.insert(t.clubMembers).values({ clubId: c.id, userId }).onConflictDoNothing();
  return { slug: c.slug, name: c.name };
}

export async function leaveClub(db: Db, userId: string, clubId: number) {
  await db.delete(t.clubMembers).where(and(eq(t.clubMembers.clubId, clubId), eq(t.clubMembers.userId, userId)));
}

export async function clubsOf(db: Db, userId: string) {
  return db
    .select({ id: t.clubs.id, name: t.clubs.name, slug: t.clubs.slug, inviteCode: t.clubs.inviteCode, leader: t.clubs.createdBy, school: t.schools.name })
    .from(t.clubMembers)
    .innerJoin(t.clubs, eq(t.clubs.id, t.clubMembers.clubId))
    .leftJoin(t.schools, eq(t.schools.id, t.clubs.schoolId))
    .where(eq(t.clubMembers.userId, userId))
    .orderBy(t.clubs.name);
}

export async function isMember(db: Db, userId: string | null, clubId: number): Promise<boolean> {
  if (!userId) return false;
  const [m] = await db.select({ u: t.clubMembers.userId }).from(t.clubMembers).where(and(eq(t.clubMembers.clubId, clubId), eq(t.clubMembers.userId, userId)));
  return Boolean(m);
}

/** Joined members, as a band once there are five (so a small club's size isn't exact). */
export async function memberBand(db: Db, clubId: number): Promise<CountBand | null> {
  const [r] = await db.select({ n: count() }).from(t.clubMembers).where(eq(t.clubMembers.clubId, clubId));
  return Number(r.n) >= K_MIN ? bandCount(Number(r.n)) : null;
}

/** The placements report: the campus report over members who added a path (from the anonymous snapshot). */
export function clubReport(cohort: Cohort, clubId: number, now = new Date()) {
  return groupReport(cohort, cohort.people.filter((p) => p.clubIds.includes(clubId)), null, now);
}
