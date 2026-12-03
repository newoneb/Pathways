// Enrichment import (D-050). Fixture people are invented; real exports never go in the repo.
import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import * as t from "../../db/schema";
import type { Db } from "../../lib/db";
import { commitEnrichment, proposeImport, schoolAlias, trackOf } from "../../lib/enrichment";
import { seedDevSchools, seedTaxonomy } from "../../lib/seed";
import { freshDb } from "../helpers/db";

const NOW = new Date("2026-12-01T12:00:00Z");
const FILE = JSON.stringify({
  schema_version: 1,
  source: "People Data Labs",
  profiles: [
    {
      name: "Test Person One",
      linkedin_url: "https://www.linkedin.com/in/test-person-one",
      experience: [
        { company: "Ice Cream Shop", title: "Team Member", industry: "Food", start_date: "2019-06", end_date: "2020-08" },
        { company: "Tamid Group at the University of Chicago", title: "President", industry: "Higher Education", start_date: "2023-01", end_date: null },
        { company: "Evercore", title: "Investment Banking Summer Analyst", industry: "Investment Banking", start_date: "2025-06", end_date: "2025-08" },
        { company: "Some Ventures", title: "Venture Capital Intern", industry: "Venture Capital & Private Equity", start_date: "2024-06", end_date: "2024-08" },
        { company: "Evercore", title: "Incoming Investment Banking Analyst", industry: "Investment Banking", start_date: "2025-09", end_date: null },
      ],
      education: [
        { school: "Some High School", degrees: [], majors: [], start_date: "2018", end_date: "2022" },
        { school: "University of Chicago", degrees: ["Bachelor of Arts", "Bachelors"], majors: ["Business Economics"], start_date: "2022-09", end_date: "2026-06" },
      ],
    },
    {
      name: "Test Person Three",
      experience: [
        { company: "Big Bank", title: "Investment Banking Summer Analyst", industry: "Financial Services", start_date: "2024-06", end_date: "2024-08" },
        { company: "Big Bank", title: "Investment Banking Analyst", industry: "Financial Services", start_date: "2024-06", end_date: null },
        { company: "Some Consultancy", title: "Summer Mentorship Program Participant", industry: "Management Consulting", start_date: "2023-06", end_date: "2023-08" },
        { company: "Software Co", title: "Intern", industry: "Computer Software", start_date: "2023-06", end_date: "2023-08" },
      ],
      education: [
        { school: "Protech Services Group, Inc", degrees: ["Bachelors"], majors: ["Economics"], start_date: "2021-09", end_date: "2025-06" },
        { school: "University of Chicago", degrees: ["Bachelors"], majors: ["Economics"], start_date: "2021-09", end_date: "2025-06" },
      ],
    },
    {
      name: "Test Person Two",
      experience: [{ company: "Goldman Sachs", title: "Analyst", industry: "Financial Services", start_date: "2020-07", end_date: null }],
      education: [{ school: "The Wharton School", degrees: ["Bachelor of Science"], majors: ["Finance"], start_date: "2016", end_date: "2020" }],
    },
  ],
});

let db: Db;
beforeEach(async () => {
  db = (await freshDb()).db as unknown as Db;
  await seedTaxonomy(db);
  await seedDevSchools(db);
});

describe("enrichment import", () => {
  it("proposes jobs, turns internships into successful attempts and leaves out club roles and pre-college jobs", async () => {
    const [p] = await proposeImport(db, FILE);
    expect(p.schoolLabel).toBe("University of Chicago");
    expect(p.gradYear).toBe(2026);
    expect(p.majorCip2).toBe("45");
    const by = (title: string) => p.jobs.find((j) => j.title.startsWith(title))!;
    expect(by("Team Member")).toMatchObject({ kind: "before", include: false });
    expect(by("President")).toMatchObject({ kind: "campus", include: false });
    expect(by("Investment Banking Summer Analyst")).toMatchObject({ kind: "internship", trackSlug: "investment-banking", include: true });
    expect(by("Venture Capital Intern")).toMatchObject({ trackSlug: "venture-capital" });
    expect(by("Investment Banking Analyst")).toMatchObject({ kind: "job", start: 2026, include: true }); // "Incoming" full-time starts at graduation
  });

  it("imports only people with a consent note and GPA band, and never stores names or profile links", async () => {
    const [admin] = await db.insert(t.users).values({ email: "admin@exits.test", emailType: "work", isAdmin: true, verifiedAt: NOW }).returning({ id: t.users.id });
    const people = await proposeImport(db, FILE);
    const include = people[0].jobs.filter((j) => j.include).map((j) => j.i);
    const results = await commitEnrichment(db, FILE, [
      { key: 0, consent: "Said yes by text, Dec 2026", gpaBand: "3.7-3.89", include },
      { key: 2, consent: "", gpaBand: "3.4-3.69", include: [0] },
    ], admin.id, NOW);
    expect(results[0].ok).toBe(true);
    expect(results[1]).toMatchObject({ ok: false });
    const [profile] = await db.select().from(t.profiles).where(eq(t.profiles.id, results[0].profileId!));
    expect(profile).toMatchObject({ source: "enrichment", provenance: "founder_entered" });
    expect(await db.select().from(t.attempts).where(eq(t.attempts.profileId, profile.id))).toHaveLength(2);
    expect(await db.select().from(t.positions).where(eq(t.positions.profileId, profile.id))).toHaveLength(1);
    const [consent] = await db.select().from(t.consents).where(eq(t.consents.profileId, profile.id));
    expect(consent.evidence).toMatch(/Said yes by text.*People Data Labs/);
    const everything = JSON.stringify([await db.select().from(t.users), await db.select().from(t.profiles), await db.select().from(t.positions), await db.select().from(t.consents)]);
    expect(everything).not.toMatch(/Test Person|linkedin/i);
  });

  it("skips provider glitches, programs and guesses, and treats a current analyst role as the full-time job", async () => {
    const p = (await proposeImport(db, FILE))[1];
    expect(p.schoolLabel).toBe("University of Chicago");
    expect(p.warnings.join()).not.toMatch(/Protech/);
    const by = (title: string) => p.jobs.find((j) => j.title === title)!;
    expect(by("Investment Banking Analyst")).toMatchObject({ kind: "job", start: 2025, include: true });
    expect(by("Summer Mentorship Program Participant")).toMatchObject({ kind: "program", include: false });
    expect(by("Intern")).toMatchObject({ trackSlug: null, include: false });
  });

  it("maps business schools to their university and reads goals from titles first", () => {
    expect(schoolAlias("The Wharton School")).toBe("University of Pennsylvania");
    expect(schoolAlias("University of Toronto - Rotman School of Management")).toBe("University of Toronto");
    expect(schoolAlias("Ben - Gurion University of the Negev")).toBe("Ben-Gurion University of the Negev");
    expect(schoolAlias("Ucl")).toBe("University College London");
    expect(schoolAlias("The London School of Economics and Political Science (Lse)")).toBe("London School of Economics and Political Science");
    expect(trackOf("Quantitative Research Intern", "Capital Markets")).toBe("quant-research"); // its own path since D-055
    expect(trackOf("Quantitative Trading Intern", "Capital Markets")).toBe("quant-trading");
    // LinkedIn's combined label can't pick between PE and VC on its own (fourth export).
    expect(trackOf("Intern", "Venture Capital & Private Equity")).toBeNull();
    expect(trackOf("Program Developer", null)).toBeNull(); // a summer camp, not software
    expect(trackOf("Software Engineering Intern", null)).toBe("big-tech-swe");
  });
});

// Fourth export (invented people with the same shapes).
const FILE4 = JSON.stringify({
  profiles: [
    {
      name: "Test Person Four",
      experience: [
        { company: "Camp Somewhere", title: "Division Head / Program Developer", industry: "Individual & Family Services", start_date: "2021-06", end_date: "2023-08" },
        { company: "Some Health Org", title: "Triage Volunteer", industry: "Hospital & Health Care", start_date: "2024-01", end_date: "2025-05" },
        { company: "Tiny Startup", title: "Founding Engineer", industry: "Research", start_date: "2025-05", end_date: "2026-03" },
        { company: "Quiet Partners", title: "Winter Analyst", industry: "Venture Capital & Private Equity", start_date: "2026-01", end_date: "2026-03" },
        { company: "Northside Growth Equity", title: "Summer Intern", industry: "Venture Capital & Private Equity", start_date: "2025-06", end_date: "2025-08" },
        { company: "Some Finance Journal", title: "Co-Founder", industry: "Media", start_date: "2022-06", end_date: null },
      ],
      education: [
        { school: "Some High School", degrees: [], majors: [], start_date: "2018-09", end_date: "2022-06" },
        { school: "University of Chicago", degrees: ["Bachelors"], majors: ["Art History", "Economics"], start_date: "2022-09", end_date: "2026-06" },
      ],
    },
    {
      name: "Test Person Five",
      experience: [
        { company: "Big Fund", title: "Rotational Intern", industry: "Financial Services", start_date: "2024-08", end_date: "2025-06" },
        { company: "Country Club", title: "Member Services", industry: "Recreation", start_date: "2023-06", end_date: "2025-09" },
      ],
      education: [{ school: "University of Chicago", degrees: [], majors: [], start_date: null, end_date: "2029-06" }],
    },
    {
      name: "Test Person Six",
      experience: [{ company: "Shop", title: "Assistant", industry: "Retail", start_date: "2021-07", end_date: "2025-08" }],
      education: [
        { school: "Some Grammar School", degrees: [], majors: [], start_date: "2019-09", end_date: "2026-01" },
        { school: "University of Bristol", degrees: ["Bachelors"], majors: ["Business"], start_date: null, end_date: null },
      ],
    },
  ],
});

describe("enrichment import: fourth export", () => {
  it("leaves out camps and volunteering, keeps founding roles and ongoing ones, and reads months", async () => {
    const [four, five, six] = await proposeImport(db, FILE4);
    const by = (p: typeof four, title: string) => p.jobs.find((j) => j.title === title)!;
    expect(by(four, "Division Head / Program Developer")).toMatchObject({ kind: "side", include: false });
    expect(by(four, "Triage Volunteer")).toMatchObject({ kind: "side", include: false });
    expect(by(four, "Founding Engineer")).toMatchObject({ kind: "job", include: true });
    expect(by(four, "Co-Founder")).toMatchObject({ kind: "job" }); // started the summer before college, still going
    // The combined label: the firm's name decides when it can, otherwise VC as before, flagged for a check.
    expect(by(four, "Winter Analyst")).toMatchObject({ kind: "internship", trackSlug: "venture-capital", include: true });
    expect(by(four, "Winter Analyst").note).toMatch(/PE or VC: check/);
    expect(by(four, "Summer Intern")).toMatchObject({ trackSlug: "private-equity" });
    // Two majors: both kept, the first as the main one, with a nudge to check.
    expect(four).toMatchObject({ majorCip2: "50", secondMajorCip2: "45", majorsListed: ["Art History", "Economics"] });
    expect(four.warnings.join()).toMatch(/Several majors/);
    // A June internship before a September start is before college, to the month.
    expect(by(five, "Rotational Intern")).toMatchObject({ kind: "before", include: false });
    expect(by(five, "Member Services")).toMatchObject({ kind: "before" });
    expect(five.warnings.join()).toMatch(/Nothing from college onward/);
    // No college dates: finishing secondary school marks the start, and hints at the class year.
    expect(by(six, "Assistant")).toMatchObject({ kind: "before", include: false });
    expect(six.warnings.join()).toMatch(/finished school in 2026, so probably 2029 or 2030/);
  });

  it("uses the admin's choice of field and second major, and asks for a field when an internship has none", async () => {
    const [admin] = await db.insert(t.users).values({ email: "admin@exits.test", emailType: "work", isAdmin: true, verifiedAt: NOW }).returning({ id: t.users.id });
    const [four] = await proposeImport(db, FILE4);
    const winter = four.jobs.find((j) => j.title === "Winter Analyst")!;
    const founding = four.jobs.find((j) => j.title === "Founding Engineer")!;
    const base = { key: 0, consent: "Agreed by text, Dec 2026", gpaBand: "unknown", majorCip2: "45", secondMajorCip2: "50", include: [winter.i, founding.i] };
    const [ok] = await commitEnrichment(db, FILE4, [{ ...base, fields: { [winter.i]: "private-equity" } }], admin.id, NOW);
    expect(ok.ok).toBe(true);
    const [p] = await db.select().from(t.profiles).where(eq(t.profiles.id, ok.profileId!));
    expect(p).toMatchObject({ majorCip2: "45", secondMajorCip2: "50", gpaBand: null });
    const attempts = await db.select({ slug: t.tracks.slug, cycle: t.attempts.cycleYear }).from(t.attempts).innerJoin(t.tracks, eq(t.tracks.id, t.attempts.trackId)).where(eq(t.attempts.profileId, p.id));
    expect(attempts).toEqual([{ slug: "private-equity", cycle: 2025 }]);
    // Ticking an internship with no field isn't silently dropped.
    const [five] = await proposeImport(db, FILE4).then((all) => all.slice(1));
    const rotational = five.jobs.find((j) => j.title === "Rotational Intern")!;
    expect(rotational.kind).toBe("before");
    const noField = four.jobs.find((j) => j.title === "Summer Intern")!;
    const [bad] = await commitEnrichment(db, FILE4, [{ ...base, include: [noField.i], fields: { [noField.i]: "not-a-field" } }], admin.id, NOW);
    expect(bad.ok).toBe(true); // an unknown pick falls back to the proposal (private equity)
  });
});
