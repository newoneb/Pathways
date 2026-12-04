// Club placement pages (D-058). A club leader creates the club and shares an invite link; members join
// (signed in) and their paths roll up into the club's page with the same rules as everything else: five or
// more verified people per figure, no names, no list of members. Membership itself is never shown.
import { randomBytes } from "node:crypto";
import { and, count, eq, ilike, isNull } from "drizzle-orm";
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

export async function createClub(db: Db, userId: string, name: string, schoolId: number | null): Promise<{ ok: true; slug: string } | { ok: false; error: string; existing?: string }> {
  const clean = name.trim().replace(/\s+/g, " ").slice(0, 80);
  if (clean.length < 2) return { ok: false, error: "Add the club's name." };
  const [mine] = await db.select({ n: count() }).from(t.clubs).where(eq(t.clubs.createdBy, userId));
  if (Number(mine.n) >= 5) return { ok: false, error: "You've created five clubs already." };
  let schoolName = "";
  if (schoolId) {
    const [s] = await db.select({ name: t.schools.name }).from(t.schools).where(eq(t.schools.id, schoolId));
    if (!s) return { ok: false, error: "Pick your school from the list." };
    schoolName = s.name;
  }
  // One page per club: the same name at the same school is the existing club, not a new one.
  const key = clubKey(clean, schoolName);
  const sameSchool = await db.select({ name: t.clubs.name, slug: t.clubs.slug }).from(t.clubs).where(schoolId ? eq(t.clubs.schoolId, schoolId) : isNull(t.clubs.schoolId));
  const dupe = sameSchool.find((c) => clubKey(c.name, schoolName) === key && key);
  if (dupe) return { ok: false, error: `${dupe.name} already has a page. Ask a member for the invite link to join it.`, existing: dupe.slug };
  const base = slugify(schoolName ? `${clean} ${schoolName}` : clean).slice(0, 70) || "club";
  for (let i = 0; i < 20; i++) {
    const slug = i ? `${base}-${i + 1}` : base;
    const [row] = await db.insert(t.clubs).values({ name: clean, slug, schoolId, inviteCode: code(), createdBy: userId }).onConflictDoNothing().returning({ id: t.clubs.id, slug: t.clubs.slug });
    if (row) {
      await db.insert(t.clubMembers).values({ clubId: row.id, userId }).onConflictDoNothing();
      return { ok: true, slug: row.slug };
    }
  }
  return { ok: false, error: "Couldn't create the club. Try a different name." };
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
  return db.select({ id: t.clubs.id, name: t.clubs.name, slug: t.clubs.slug, inviteCode: t.clubs.inviteCode, leader: t.clubs.createdBy }).from(t.clubMembers).innerJoin(t.clubs, eq(t.clubs.id, t.clubMembers.clubId)).where(eq(t.clubMembers.userId, userId)).orderBy(t.clubs.name);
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
