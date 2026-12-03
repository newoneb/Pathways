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
    expect(trackOf("Quantitative Research Intern", "Capital Markets")).toBe("quant-trading");
    expect(trackOf("Intern", "Venture Capital & Private Equity")).toBe("venture-capital");
  });
});
