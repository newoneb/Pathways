// D-074: the demo cohort. Careers hang together (one stint after another, every recruiting attempt leading
// somewhere), the mix lands near the published figures it was tuned to, and made-up people count only when
// demo data is shown and never in the milestones.
import { eq, sql } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import * as t from "../../db/schema";
import { DEMO_SCHOOLS, countDemo, deleteDemoBatch, demoCohortStats, loadDemoSchool, simulateSchool } from "../../lib/demo-cohort";
import { milestones } from "../../lib/milestones";
import { recompute } from "../../lib/recompute";
import { seedCuratedFirms } from "../../lib/refdata";
import { seedDevSchools, seedTaxonomy } from "../../lib/seed";
import { freshDb, type TestDb } from "../helpers/db";

const UCHICAGO = DEMO_SCHOOLS.findIndex((s) => s.name === "UChicago");
const NOW = 2026;

describe("demo careers (simulated in memory)", () => {
  const careers = [0, 5, 9, 17, 20, 24, 31, 46].flatMap((i) => simulateSchool(i, { perSchool: 300 }));

  it("run one stint after another, from graduation to now", () => {
    for (const c of careers) {
      expect(c.stints[0].start).toBe(c.gradYear);
      c.stints.forEach((s, k) => {
        if (k > 0) expect(s.start).toBe(c.stints[k - 1].end);
        expect(s.start).toBeLessThanOrEqual(NOW);
        if (s.end !== null) expect(s.end).toBeGreaterThan(s.start);
      });
      expect(c.stints[c.stints.length - 1].end).toBeNull();
    }
  });

  it("tie every recruiting attempt to the stint that followed it", () => {
    for (const c of careers) {
      for (const tr of c.tries) expect(c.stints[tr.next]).toBeDefined();
      // Got Plan A at some point exactly when an attempt for that path ended in an accepted offer.
      expect(c.gotA).toBe(c.tries.some((tr) => tr.track === c.path.track && tr.outcome === "offer_accepted"));
    }
  });

  it("includes people who missed Plan A and got it later, and people who got it and left", () => {
    const later = careers.filter((c) => c.tries[0] && c.tries[0].outcome !== "offer_accepted" && c.gotA);
    const leftPlanA = careers.filter((c) => c.tries[0]?.outcome === "offer_accepted" && c.stints.length > 1 && c.stints[c.stints.length - 1].role !== c.stints[0].role);
    expect(later.length).toBeGreaterThan(50);
    expect(leftPlanA.length).toBeGreaterThan(200);
  });

  it("lands near the published figures it was tuned to", () => {
    const s = demoCohortStats(careers);
    expect(s.mdStudentsWithGapYear).toBeGreaterThan(55); // AAMC 2025: 72.7%
    expect(s.jdStudentsWhoWorkedFirst).toBeGreaterThan(50); // LSAC 2024-25: 65% applied after 22
    expect(s.phdToPostdoc).toBeGreaterThan(25);
    expect(s.phdToPostdoc).toBeLessThan(55); // NSF SED 2024: 39%
    expect(s.teachersStillTeachingAfterTwoYears).toBeGreaterThan(40);
    expect(s.teachersStillTeachingAfterTwoYears).toBeLessThan(80); // Donaldson & Johnson 2011: 60.5%
    expect(s.planAFirstTry).toBeGreaterThan(30);
    expect(s.planAFirstTry).toBeLessThan(70);
  });

  it("is the same every time for the same school and seed", () => {
    expect(JSON.stringify(simulateSchool(5, { perSchool: 50 }))).toBe(JSON.stringify(simulateSchool(5, { perSchool: 50 })));
  });
});

describe("demo cohort in the database", () => {
  let db: TestDb;
  beforeEach(async () => {
    db = await freshDb();
    await seedTaxonomy(db.db);
    await seedCuratedFirms(db.db);
    await seedDevSchools(db.db);
  });
  afterEach(async () => {
    await db.client.close();
  });

  it("loads a school's people already approved, rewrites them when run again, and deletes them all", async () => {
    expect(await loadDemoSchool(db.db, UCHICAGO, { perSchool: 40 })).toBe(40);
    expect(await loadDemoSchool(db.db, UCHICAGO, { perSchool: 40 })).toBe(40);
    expect(await countDemo(db.db)).toBe(40);
    const [approved] = await db.db.select({ n: sql<number>`count(*)::int` }).from(t.profiles).where(eq(t.profiles.reviewStatus, "approved"));
    expect(Number(approved.n)).toBe(40);
    const [moves] = await db.db.select({ n: sql<number>`count(*)::int` }).from(t.positions);
    expect(Number(moves.n)).toBeGreaterThan(60); // most people have had more than one job by now
    while ((await deleteDemoBatch(db.db, 15)) > 0);
    expect(await countDemo(db.db)).toBe(0);
  });

  it("counts in the public numbers only when shown, and never in the milestones", async () => {
    await loadDemoSchool(db.db, UCHICAGO, { perSchool: 60 });
    const off = await recompute(db.db, { includeSynthetic: false });
    expect(off.profiles).toBe(0);
    expect(off.demo).toBe(0);
    const on = await recompute(db.db, { includeSynthetic: true });
    expect(on.profiles).toBe(60);
    expect(on.demo).toBe(1);
    const m = await milestones(db.db);
    for (const key of ["contributors", "applications", "unsuccessful", "communities"]) expect(m.list.find((x) => x.key === key)!.value).toBe(0);
  });
});
