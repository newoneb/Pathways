// D-075: the hourly recompute skips runs whose inputs haven't changed, the cohort snapshot is one compressed
// blob, the sitemap reads page keys instead of the cohort, and a demo school loads whole or not at all.
import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import * as t from "../../db/schema";
import { cohortPages, decodeCohort, encodeCohort, loadCohort, readCohortSnapshot, snapshotPages } from "../../lib/cohort";
import type { Db } from "../../lib/db";
import { DEMO_SCHOOLS, demoSchoolsLoaded, loadDemoSchool } from "../../lib/demo-cohort";
import { sitemapEntries } from "../../lib/queries";
import { INPUTS_TRIED, inputFingerprint, recompute, recomputeIfChanged } from "../../lib/recompute";
import { seedCuratedFirms } from "../../lib/refdata";
import { seedDevSchools, seedTaxonomy } from "../../lib/seed";
import { setSetting } from "../../lib/settings";
import { freshDb } from "../helpers/db";
import { addMany, addPerson } from "../helpers/people";

let db: Db;
beforeEach(async () => {
  db = (await freshDb()).db as unknown as Db;
  await seedTaxonomy(db);
  await seedDevSchools(db);
});

const IB: [string, string, number] = ["investment-banking-analyst", "evercore", 2020];
const runs = async () => (await db.select().from(t.recomputeRuns)).length;

describe("hourly recompute skips unchanged inputs", () => {
  it("rebuilds the first time, skips while nothing changes, and rebuilds after a change", async () => {
    await addMany(db, 6, { school: "university-of-chicago", gradYear: 2020, positions: [IB] });
    expect((await recomputeIfChanged(db, { includeSynthetic: false })).skipped).toBeUndefined();
    expect(await runs()).toBe(1);
    expect(await recomputeIfChanged(db, { includeSynthetic: false })).toEqual({ skipped: 1 });
    expect(await runs()).toBe(1);
    await addPerson(db, { school: "university-of-chicago", gradYear: 2020, positions: [IB] });
    expect((await recomputeIfChanged(db, { includeSynthetic: false })).profiles).toBe(7);
    expect(await runs()).toBe(2);
  });

  it("notices edits and deletions, not just new rows, and the demo switch", async () => {
    const [p] = await addMany(db, 5, { gradYear: 2020, positions: [IB] });
    const before = await inputFingerprint(db, false);
    await db.update(t.positions).set({ satisfaction: 2 }).where(eq(t.positions.profileId, p.profileId));
    const edited = await inputFingerprint(db, false);
    expect(edited).not.toBe(before);
    await db.delete(t.positions).where(eq(t.positions.profileId, p.profileId));
    expect(await inputFingerprint(db, false)).not.toBe(edited);
    expect(await inputFingerprint(db, true)).not.toBe(await inputFingerprint(db, false));
  });

  it("ignores changes recompute doesn't read (reminder emails, new employers)", async () => {
    const [p] = await addMany(db, 5, { gradYear: 2020, positions: [IB] });
    const before = await inputFingerprint(db, false);
    await db.update(t.users).set({ lastRemindedAt: new Date() }).where(eq(t.users.id, p.userId));
    await db.insert(t.orgs).values({ name: "Brand New Employer", slug: "brand-new-employer", type: "corp", source: "auto" });
    expect(await inputFingerprint(db, false)).toBe(before);
  });

  it("waits a few hours before retrying inputs whose run started and never finished", async () => {
    await addMany(db, 5, { gradYear: 2020, positions: [IB] });
    await setSetting(db, INPUTS_TRIED, await inputFingerprint(db, false)); // as if a run had been cut off
    expect(await recomputeIfChanged(db, { includeSynthetic: false })).toEqual({ skipped: 1, waitingForRetry: 1, attempts: 1 });
    const later = new Date(Date.now() + 4 * 60 * 60 * 1000);
    expect((await recomputeIfChanged(db, { includeSynthetic: false, now: later })).profiles).toBe(5);
  });

  it("waits longer after each run that doesn't finish", async () => {
    await addMany(db, 5, { gradYear: 2020, positions: [IB] });
    await setSetting(db, INPUTS_TRIED, `${await inputFingerprint(db, false)}#3`); // three runs cut off in a row
    const hours = (h: number) => new Date(Date.now() + h * 60 * 60 * 1000);
    expect((await recomputeIfChanged(db, { includeSynthetic: false, now: hours(6) })).waitingForRetry).toBe(1); // waits 12 hours
    expect((await recomputeIfChanged(db, { includeSynthetic: false, now: hours(13) })).profiles).toBe(5);
  });
});

describe("compressed cohort snapshot", () => {
  it("round-trips and is much smaller than the JSON", async () => {
    await addMany(db, 30, { school: "university-of-chicago", gradYear: 2020, positions: [IB], attempt: { track: "investment-banking", outcome: "offer_accepted" } });
    await recompute(db, { includeSynthetic: false });
    const rows = await readCohortSnapshot(db);
    expect(rows).toHaveLength(30);
    expect(decodeCohort(encodeCohort(rows))).toEqual(rows);
    expect(encodeCohort(rows).length).toBeLessThan(JSON.stringify(rows).length / 4);
    const [snap] = await db.select().from(t.cohortSnapshots);
    expect(snap.people).toBe(30);
    expect((await loadCohort(db)).people).toHaveLength(30);
  });

  it("falls back to the old per-person rows before the first new recompute", async () => {
    await addMany(db, 5, { gradYear: 2020, positions: [IB] });
    await recompute(db, { includeSynthetic: false });
    const rows = await readCohortSnapshot(db);
    await db.delete(t.cohortSnapshots);
    await db.insert(t.cohortFacts).values(rows.map((r) => ({ ...r, facts: r.facts as unknown as Record<string, unknown> })));
    expect(await readCohortSnapshot(db)).toEqual(rows);
  });

  it("stores the sitemap's class and report pages, matching what the cohort gives", async () => {
    await addMany(db, 6, { school: "university-of-chicago", gradYear: 2021, positions: [IB], attempt: { track: "investment-banking", outcome: "no_offer" } });
    await recompute(db, { includeSynthetic: false });
    const pages = await snapshotPages(db);
    expect(pages).toEqual(cohortPages((await loadCohort(db)).people));
    const urls = await sitemapEntries(db);
    expect(urls).toContain("/schools/university-of-chicago/2021");
    expect(urls).toContain("/reports/university-of-chicago/investment-banking");
  });
});

describe("demo load", () => {
  beforeEach(async () => {
    await seedCuratedFirms(db);
  });
  const UCHICAGO = DEMO_SCHOOLS.findIndex((s) => s.name === "UChicago");

  it("reports which schools have people, so an interrupted load can be finished", async () => {
    expect(await demoSchoolsLoaded(db)).toEqual([]);
    await loadDemoSchool(db, UCHICAGO, { perSchool: 20 });
    expect(await demoSchoolsLoaded(db)).toEqual([UCHICAGO]);
  });

  it("leaves nothing behind when a school fails partway", async () => {
    // With no roles the loader stops at the first job, after writing users and profiles.
    await db.delete(t.roles);
    await expect(loadDemoSchool(db, UCHICAGO, { perSchool: 20 })).rejects.toThrow(/unknown role/);
    expect(await demoSchoolsLoaded(db)).toEqual([]);
    expect(await db.select().from(t.profiles)).toHaveLength(0);
  });

  const PRINCETON = DEMO_SCHOOLS.findIndex((s) => s.name === "Princeton");
  it("finds a firm that arrived under another list's slug", async () => {
    await db.update(t.orgs).set({ slug: "general-mills-inc" }).where(eq(t.orgs.slug, "general-mills"));
    expect(await loadDemoSchool(db, PRINCETON, { perSchool: 20 })).toBe(20);
    expect(await db.select().from(t.orgs).where(eq(t.orgs.slug, "general-mills"))).toHaveLength(0);
  });

  it("adds a firm that isn't in the database from the seed files", async () => {
    await db.delete(t.orgs).where(eq(t.orgs.slug, "general-mills"));
    expect(await loadDemoSchool(db, PRINCETON, { perSchool: 20 })).toBe(20);
    const [gm] = await db.select().from(t.orgs).where(eq(t.orgs.slug, "general-mills"));
    expect(gm.name).toBe("General Mills");
  });
});
