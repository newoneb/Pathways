// D-076: "where they went" by field, with employers and roles inside, on firm, Plan B and school pages,
// built from the anonymous snapshot with filters, a field opened up, and the share who reached the goal.
import { beforeEach, describe, expect, it } from "vitest";
import { campusReport } from "../../lib/campus";
import { loadCohort } from "../../lib/cohort";
import type { Db } from "../../lib/db";
import { exploreAfterOrg, explorePlanB } from "../../lib/explore";
import { getExits, getPlanB } from "../../lib/queries";
import { recompute } from "../../lib/recompute";
import { seedDevSchools, seedTaxonomy } from "../../lib/seed";
import { freshDb } from "../helpers/db";
import { addMany } from "../helpers/people";

let db: Db;
beforeEach(async () => {
  db = (await freshDb()).db as unknown as Db;
  await seedTaxonomy(db);
  await seedDevSchools(db);
});

const IB = (start = 2018): [string, string, number] => ["investment-banking-analyst", "evercore", start];

describe("where people went, by field", () => {
  it("names a destination firm with 15+ verified people, and counts the rest by kind", async () => {
    await addMany(db, 15, { gradYear: 2018, positions: [IB(), ["private-equity-associate", "blackstone", 2020]] });
    await addMany(db, 6, { gradYear: 2018, positions: [IB(), ["private-equity-associate", "kkr", 2020]] }); // KKR: under 15 people
    await recompute(db, { includeSynthetic: false });
    const view = await getExits(db, "evercore");
    if (view.status !== "ok") throw new Error("expected a page");
    const { fields, drill } = await exploreAfterOrg(db, view.orgId, null, { field: "field:pe" });
    if (fields.status !== "ok") throw new Error("expected a breakdown");
    const [pe] = fields.rows;
    expect(pe.label).toBe("Private equity and growth equity");
    expect(pe.employers.map((e) => e.name)).toEqual(["Blackstone"]);
    expect(pe.otherEmployers).toEqual({ label: "Other private equity firms", band: "5-9" });
    expect(pe.roles.map((r) => r.label)).toEqual(["Private Equity Associate"]);
    expect(drill?.row.key).toBe("field:pe");
    // Filtered to a GPA nobody here has: nothing to show.
    expect((await exploreAfterOrg(db, view.orgId, null, { gpa: "<3.0" })).fields.status).toBe("suppressed");
  });

  it("never lists a placeholder employer by name", async () => {
    await addMany(db, 16, { gradYear: 2018, positions: [IB(), ["mba-student", "mba-program", 2021]] });
    await recompute(db, { includeSynthetic: false });
    const view = await getExits(db, "evercore");
    if (view.status !== "ok") throw new Error("expected a page");
    const { fields } = await exploreAfterOrg(db, view.orgId, null, {});
    if (fields.status !== "ok") throw new Error("expected a breakdown");
    expect(fields.rows[0].label).toBe("Graduate school");
    expect(fields.rows[0].employers).toEqual([]);
  });

  it("shows Plan B moves by field, and how many later got the goal", async () => {
    await addMany(db, 4, {
      school: "university-of-chicago",
      gradYear: 2020,
      positions: [["transaction-advisory-associate", "deloitte", 2020], ["investment-banking-associate", "evercore", 2022]],
      attempt: { track: "investment-banking", outcome: "no_offer", nextIndex: 0 },
    });
    await addMany(db, 4, {
      school: "university-of-chicago",
      gradYear: 2020,
      positions: [["transaction-advisory-associate", "deloitte", 2020]],
      attempt: { track: "investment-banking", outcome: "no_offer", nextIndex: 0 },
    });
    await recompute(db, { includeSynthetic: false });
    const view = await getPlanB(db, "investment-banking");
    if (view.status !== "ok") throw new Error("expected a page");
    const ex = await explorePlanB(db, view.track.id, {});
    if (ex.fields.status !== "ok") throw new Error("expected a breakdown");
    const [row] = ex.fields.rows;
    expect(row.label).toBe("Transaction, valuation and restructuring advisory");
    expect(row.roles[0].label).toBe("Transaction Advisory Associate");
    expect(ex.goalFamily).toBeTruthy();
    expect(row.detail?.goal?.pct).toBe(50); // 4 of 8 later reached the goal's role family
  });

  it("gives a school's first jobs by field from the anonymous snapshot", async () => {
    await addMany(db, 7, { school: "university-of-chicago", gradYear: 2020, positions: [["software-engineer", "google", 2020]] });
    await recompute(db, { includeSynthetic: false });
    const cohort = await loadCohort(db);
    const [id] = [...cohort.schools].find(([, s]) => s.slug === "university-of-chicago")!;
    const report = campusReport(cohort, id, null, new Date(), { field: "field:tech" });
    if (report.firstJobs.status !== "ok") throw new Error("expected a breakdown");
    expect(report.firstJobsDrill?.row.key).toBe("field:tech");
    expect(report.firstJobs.rows[0]).toMatchObject({ label: "Software and AI engineering", band: "5-9" });
    expect(report.firstJobs.rows[0].employers).toEqual([]); // Google has 7 verified people here, under 15
  });
});
