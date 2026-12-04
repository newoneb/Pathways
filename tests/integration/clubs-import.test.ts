// D-070: clubs on people's paths, and clubs brought in with imported profiles. Fixture people are invented.
import { and, eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import * as t from "../../db/schema";
import { addOwnClub, cleanClubName, clubsOf, createClub } from "../../lib/clubs";
import type { Db } from "../../lib/db";
import { clubOfRole, commitEnrichment, proposeImport } from "../../lib/enrichment";
import { seedDevSchools, seedTaxonomy } from "../../lib/seed";
import { freshDb } from "../helpers/db";

const NOW = new Date("2026-12-03T12:00:00Z");
const uchicago = [{ school: "University of Chicago", degrees: ["Bachelors"], majors: ["Economics"], start_date: "2022-09", end_date: "2026-06" }];
const FILE = JSON.stringify({
  profiles: [
    {
      name: "Club Person A",
      experience: [
        { company: "Tamid Group at the University of Chicago", title: "Member", industry: "Higher Education", start_date: "2023-01", end_date: "2024-06" },
        { company: "University of Chicago Real Estate Investment Group", title: "President", industry: "Real Estate", start_date: "2024-01", end_date: null },
        { company: "University of Chicago Music Business Organization", title: "Head of Communications", industry: "Music", start_date: "2024-01", end_date: "2025-06" },
        { company: "Polsky Center at the University of Chicago", title: "Business Development Intern", industry: "Higher Education", start_date: "2024-06", end_date: "2024-08" },
        { company: "Evercore", title: "Investment Banking Summer Analyst", industry: "Investment Banking", start_date: "2025-06", end_date: "2025-08" },
      ],
      education: uchicago,
    },
    {
      name: "Club Person B",
      experience: [
        { company: "Tamid Group", title: "Fund Member", industry: "Professional Training & Coaching", start_date: "2023-01", end_date: "2024-06" },
        { company: "Gotham Chi", title: "Analyst", industry: "Professional Training & Coaching", start_date: "2024-01", end_date: null },
        { company: "Goldman Sachs", title: "Investment Banking Summer Analyst", industry: "Financial Services", start_date: "2025-06", end_date: "2025-08" },
      ],
      education: uchicago,
    },
  ],
});

let db: Db;
let adminId: string;
const schoolId = async (name: string) => (await db.select({ id: t.schools.id }).from(t.schools).where(eq(t.schools.name, name)))[0].id;
const person = async (email: string, school: string) => {
  const [u] = await db.insert(t.users).values({ email, emailType: "personal", verifiedAt: NOW }).returning({ id: t.users.id });
  await db.insert(t.profiles).values({ userId: u.id, schoolId: await schoolId(school), gradYear: 2026, degreeLevel: "bachelors", majorCip2: "45", gpaBand: "3.7-3.89" });
  return u.id;
};
const decide = (key: number, clubs: string[], extra: Partial<Parameters<typeof commitEnrichment>[2][number]> = {}) => ({ key, consent: "Agreed by text, Dec 2026", gpaBand: "unknown", include: [] as number[], clubs, ...extra });

beforeEach(async () => {
  db = (await freshDb()).db as unknown as Db;
  await seedTaxonomy(db);
  await seedDevSchools(db);
  [{ id: adminId }] = await db.insert(t.users).values({ email: "admin@exits.test", emailType: "work", isAdmin: true, verifiedAt: NOW }).returning({ id: t.users.id });
});

describe("finding clubs in a career history (D-070)", () => {
  it("knows student clubs from research centers, companies and the university itself", () => {
    const at = (org: string, kind: "job" | "internship" | "campus" = "internship", school = "University of Chicago") => clubOfRole(org, kind, school);
    expect(at("Tamid Group at the University of Chicago", "campus")).toBe("TAMID Group");
    expect(at("Gotham Chi", "campus")).toBe("Gotham Chi");
    expect(at("University of Chicago Real Estate Investment Group")).toBe("University of Chicago Real Estate Investment Group");
    expect(at("Rice Consulting", "internship", "Rice University")).toBe("Rice Consulting"); // the school's own name plus a club word
    expect(at("Harvard Undergraduate Engineering Society (Hues)", "campus", "Harvard University")).toBe("Harvard Undergraduate Engineering Society (HUES)");
    expect(at("Pi Beta Phi Fraternity for Women", "campus")).toBe("Pi Beta Phi Fraternity for Women");
    expect(at("Polsky Center at the University of Chicago")).toBeNull();
    expect(at("Uchicago Institute for Climate and Sustainable Growth")).toBeNull();
    expect(at("University of Chicago", "campus")).toBeNull();
    expect(at("Up Campus Student Living", "campus")).toBeNull();
    expect(at("Chicago Atlantic", "job")).toBeNull();
    expect(at("Sigma Actuarial Consulting Group, Inc.", "job")).toBeNull();
    expect(at("Thematic Trading Group", "job")).toBeNull(); // a club word alone, nowhere near campus
    expect(at("Some Finance Journal", "job")).toBeNull();
    expect(clubOfRole("Tamid Group", "before", "University of Chicago")).toBeNull(); // a high-school club isn't one
    expect(cleanClubName("Tamid Group at Ut - Austin")).toBe("TAMID Group");
  });
});

describe("clubs in the profile import (D-070)", () => {
  it("proposes each club once, matched to its page at their school, and never counts a club as an internship", async () => {
    const leader = await person("leader@exits.test", "University of Chicago");
    await createClub(db, leader, "TAMID", await schoolId("University of Chicago"));
    const [a, b] = await proposeImport(db, FILE);
    expect(a.clubs.map((c) => [c.name, Boolean(c.match)])).toEqual([
      ["TAMID Group", true],
      ["University of Chicago Real Estate Investment Group", false],
      ["University of Chicago Music Business Organization", false],
    ]);
    // An earlier version counted this as a successful PR internship.
    expect(a.jobs.find((j) => j.org.startsWith("University of Chicago Music"))).toMatchObject({ kind: "campus", include: false, trackSlug: null, note: "Club: University of Chicago Music Business Organization" });
    expect(a.jobs.find((j) => j.org.startsWith("Polsky"))).toMatchObject({ kind: "internship" });
    expect(a.jobs.find((j) => j.org === "Evercore")).toMatchObject({ trackSlug: "investment-banking", include: true });
    expect(b.clubs.map((c) => c.name)).toEqual(["TAMID Group", "Gotham Chi"]);
    expect(a.already).toBeNull();
  });

  it("joins existing club pages or starts them, and adds the memberships", async () => {
    const leader = await person("leader@exits.test", "University of Chicago");
    await createClub(db, leader, "TAMID", await schoolId("University of Chicago"));
    const [a, b] = await proposeImport(db, FILE);
    const results = await commitEnrichment(db, FILE, [decide(0, a.clubs.map((c) => c.name), { include: a.jobs.filter((j) => j.include).map((j) => j.i) }), decide(1, b.clubs.map((c) => c.name), { include: b.jobs.filter((j) => j.include).map((j) => j.i) })], adminId, NOW);
    expect(results.map((r) => [r.ok, r.clubs])).toEqual([[true, 3], [true, 2]]);
    const userOf = async (profileId: number) => (await db.select({ u: t.profiles.userId }).from(t.profiles).where(eq(t.profiles.id, profileId)))[0].u;
    expect((await clubsOf(db, await userOf(results[0].profileId!))).map((c) => c.name)).toEqual(["TAMID", "University of Chicago Music Business Organization", "University of Chicago Real Estate Investment Group"]);
    expect((await clubsOf(db, await userOf(results[1].profileId!))).map((c) => c.name)).toEqual(["Gotham Chi", "TAMID"]);
    // One TAMID page with three members; the new pages have no leader.
    const clubs = await db.select().from(t.clubs);
    expect(clubs.filter((c) => /tamid/i.test(c.name))).toHaveLength(1);
    expect(clubs.find((c) => c.name === "Gotham Chi")).toMatchObject({ createdBy: null, schoolId: await schoolId("University of Chicago") });
    const tamid = clubs.find((c) => c.name === "TAMID")!;
    expect(await db.select().from(t.clubMembers).where(eq(t.clubMembers.clubId, tamid.id))).toHaveLength(3);
    // The club role isn't a recruiting win; the real internships are.
    const wins = await db.select({ slug: t.tracks.slug }).from(t.attempts).innerJoin(t.tracks, eq(t.tracks.id, t.attempts.trackId)).where(eq(t.attempts.profileId, results[0].profileId!));
    expect(wins.map((w) => w.slug).sort()).toEqual(["business-development", "investment-banking"]);
  });

  it("recognises people already imported and only adds their clubs, pointing out clubs counted as wins", async () => {
    const [a0] = await proposeImport(db, FILE);
    const [first] = await commitEnrichment(db, FILE, [decide(0, [], { include: a0.jobs.filter((j) => j.include).map((j) => j.i) })], adminId, NOW);
    // An earlier version also counted the music club as a successful PR internship.
    const [pr] = await db.select({ id: t.tracks.id }).from(t.tracks).where(eq(t.tracks.slug, "pr-communications"));
    await db.insert(t.attempts).values({ profileId: first.profileId!, trackId: pr.id, cycleYear: 2023, stageReached: "offer", outcome: "offer_accepted" });

    const [a, b] = await proposeImport(db, FILE);
    expect(a.already).toEqual({ profileId: first.profileId, clubItems: ["University of Chicago Music Business Organization is counted as a successful pr communications attempt (2023)"] });
    expect(b.already).toBeNull();

    const before = (await db.select().from(t.profiles)).length;
    const [added] = await commitEnrichment(db, FILE, [decide(0, ["TAMID Group", "Gotham Chi"], { mode: "clubs", profileId: first.profileId })], adminId, NOW);
    expect(added).toMatchObject({ ok: true, profileId: first.profileId, clubs: 2 });
    expect((await db.select().from(t.profiles)).length).toBe(before); // nobody imported twice
    const [rec] = await db.select({ u: t.profiles.userId }).from(t.profiles).where(eq(t.profiles.id, first.profileId!));
    expect((await clubsOf(db, rec.u)).map((c) => c.name)).toEqual(["Gotham Chi", "TAMID Group"]);

    // Only to the record the file matched.
    const [wrong] = await commitEnrichment(db, FILE, [decide(0, ["TAMID Group"], { mode: "clubs", profileId: first.profileId! + 100 })], adminId, NOW);
    expect(wrong.ok).toBe(false);
  });
});

describe("adding clubs from your own path (D-070)", () => {
  it("picks the existing club for a new spelling, starts a page for a new club, and keeps schools apart", async () => {
    const chicago = await schoolId("University of Chicago");
    const leader = await person("leader@exits.test", "University of Chicago");
    await createClub(db, leader, "TAMID Group", chicago);
    const me = await person("me@exits.test", "University of Chicago");
    const joined = await addOwnClub(db, me, { clubId: null, name: "Tamid at UChicago" });
    expect(joined).toMatchObject({ ok: true, created: false, club: { name: "TAMID Group" } });
    const started = await addOwnClub(db, me, { clubId: null, name: "Maroon Investment Society" });
    expect(started).toMatchObject({ ok: true, created: true });
    const [made] = await db.select().from(t.clubs).where(eq(t.clubs.name, "Maroon Investment Society"));
    expect(made).toMatchObject({ createdBy: me, schoolId: chicago });
    // Somewhere else, the same name is a different club.
    const other = await person("other@exits.test", "Harvard University");
    expect(await addOwnClub(db, other, { clubId: null, name: "TAMID Group" })).toMatchObject({ ok: true, created: true });
    expect(await db.select().from(t.clubs).where(eq(t.clubs.name, "TAMID Group"))).toHaveLength(2);
    // Picking from the list joins that exact club.
    const [tamidChicago] = await db.select().from(t.clubs).where(and(eq(t.clubs.name, "TAMID Group"), eq(t.clubs.schoolId, chicago)));
    expect(await addOwnClub(db, other, { clubId: tamidChicago.id, name: "" })).toMatchObject({ ok: true, created: false });
    expect((await clubsOf(db, other)).map((c) => c.school).sort()).toEqual(["Harvard University", "University of Chicago"]);
  });

  it("limits new pages to five per person", async () => {
    const me = await person("me@exits.test", "University of Chicago");
    for (let i = 1; i <= 5; i++) expect((await addOwnClub(db, me, { clubId: null, name: `Club Number ${"ABCDE"[i - 1]}` })).ok).toBe(true);
    expect(await addOwnClub(db, me, { clubId: null, name: "Club Number F" })).toMatchObject({ ok: false, error: expect.stringMatching(/five club pages/) });
  });
});
