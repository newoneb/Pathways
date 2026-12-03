// D-052: records an admin enters may have no GPA. They count everywhere except GPA comparisons.
import { eq, inArray } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import * as t from "../../db/schema";
import { filterCohort, loadCohort } from "../../lib/cohort";
import type { Db } from "../../lib/db";
import { recompute } from "../../lib/recompute";
import { commitImport, previewImport } from "../../lib/records";
import { seedDevSchools, seedTaxonomy } from "../../lib/seed";
import { validateSubmission } from "../../lib/submit";
import { freshDb } from "../helpers/db";
import { addMany } from "../helpers/people";

const NOW = new Date("2026-12-01T12:00:00Z");
let db: Db;
let school: number;

beforeEach(async () => {
  db = (await freshDb()).db as unknown as Db;
  await seedTaxonomy(db);
  await seedDevSchools(db);
  school = (await db.select().from(t.schools).where(eq(t.schools.slug, "university-of-chicago")))[0].id;
});

const base = { email: "a@uchicago.edu", attest13: true, attestAdultOrEnrolled: true, schoolId: null, gradYear: 2024, degreeLevel: "bachelors", majorCip2: "45", interests: [], positions: [{ orgName: "Evercore", roleName: "Investment Banking Analyst", startYear: 2024 }], attempts: [] };

describe("GPA not known", () => {
  it("is refused for self-submissions and allowed only where an admin enters the record", () => {
    expect(validateSubmission({ ...base, gpaBand: "unknown" }, NOW).ok).toBe(false);
    expect(validateSubmission({ ...base, gpaBand: "" }, NOW).ok).toBe(false);
    const v = validateSubmission({ ...base, gpaBand: "unknown" }, NOW, { gpaOptional: true });
    expect(v.ok && v.value.gpaBand).toBe(null);
    expect(validateSubmission({ ...base, gpaBand: "4.0-ish" }, NOW, { gpaOptional: true }).ok).toBe(false);
    const known = validateSubmission({ ...base, gpaBand: "3.9+" }, NOW, { gpaOptional: true });
    expect(known.ok && known.value.gpaBand).toBe("3.9+");
  });

  it("counts for school numbers but never matches a GPA filter", async () => {
    const spec = { school: "university-of-chicago", gradYear: 2024, positions: [["investment-banking-analyst", "evercore", 2024]] as [string, string, number][] };
    await addMany(db, 6, { ...spec, gpa: "3.7-3.89" });
    const unknown = await addMany(db, 6, spec);
    await db.update(t.profiles).set({ gpaBand: null }).where(inArray(t.profiles.id, unknown.map((u) => u.profileId)));
    await recompute(db, { now: NOW });
    const cohort = await loadCohort(db);
    expect(filterCohort(cohort, { schoolId: school })).toHaveLength(12);
    expect(filterCohort(cohort, { schoolId: school, gpaBand: "3.7-3.89" })).toHaveLength(6);
    // "Within one band" of the lowest band must not pull in unknowns either.
    expect(filterCohort(cohort, { schoolId: school, gpaBand: "<3.0", gpaNear: true })).toHaveLength(0);
  });

  it("CSV import accepts a blank GPA with a warning and stores no band", async () => {
    const header = "email,school,grad_year,degree,major,gpa,original_goal,job1_employer,job1_role,job1_start,job1_end,job1_pay_band,tried_for,tried_year,furthest_stage,outcome,consent_note,evidence_verified";
    const csv = [header, `,University of Chicago,2024,bachelors,Economics,,,Deloitte,Transaction Advisory Associate,2024,,,,,,,"Agreed by text, Dec 2026",no`].join("\n");
    const rows = await previewImport(db, csv, NOW);
    expect(rows[0].ok).toBe(true);
    expect(rows[0].warnings.join()).toMatch(/GPA not known/);
    const [admin] = await db.insert(t.users).values({ email: "admin@exits.test", emailType: "work", isAdmin: true, verifiedAt: NOW }).returning({ id: t.users.id });
    const done = await commitImport(db, rows, admin.id, NOW);
    const [p] = await db.select().from(t.profiles).where(eq(t.profiles.id, done.ids[0]));
    expect(p.gpaBand).toBeNull();
  });
});
