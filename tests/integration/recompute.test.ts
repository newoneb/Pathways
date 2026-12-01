// Aggregates end to end on Postgres: roll-ups (§14.5), k-anonymity (§14.1-2), deletion (§14.6),
// synthetic exclusion, school ranks (F7), observed paths (C4).
import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import * as t from "../../db/schema";
import { deleteAccount } from "../../lib/auth";
import type { Db } from "../../lib/db";
import { getExits, getSchool } from "../../lib/queries";
import { recompute } from "../../lib/recompute";
import { seedDevSchools, seedTaxonomy } from "../../lib/seed";
import { freshDb } from "../helpers/db";
import { addMany, addPerson } from "../helpers/people";

let db: Db;
beforeEach(async () => {
  db = (await freshDb()).db as unknown as Db;
  await seedTaxonomy(db);
  await seedDevSchools(db);
});

const IB = (org: string): [string, string, number] => ["investment-banking-analyst", org, 2020];

describe("recompute", () => {
  it("rolls orgs with fewer than 15 verified people up to their type (§14.5)", async () => {
    await addMany(db, 15, { positions: [IB("evercore"), ["private-equity-associate", "blackstone", 2022]] });
    await addMany(db, 14, { positions: [IB("lazard"), ["private-equity-associate", "kkr", 2022]] });
    await recompute(db, { includeSynthetic: false });
    expect((await getExits(db, "evercore")).status).toBe("ok");
    expect((await getExits(db, "lazard")).status).toBe("rolled_up");
    const [bank] = await db.select().from(t.nodeStatsAgg).where(eq(t.nodeStatsAgg.node, "*|bank|*|*"));
    expect(bank.nVerified).toBe(29);
  });

  it("never shows a destination below k and hides a complementary one (§14.1-2)", async () => {
    await addMany(db, 10, { positions: [IB("evercore"), ["private-equity-associate", "blackstone", 2022]] });
    await addMany(db, 3, { positions: [IB("evercore"), ["hedge-fund-analyst", "citadel", 2022]] });
    await addMany(db, 2, { positions: [IB("evercore"), ["mba-student", "mba-program", 2022]] });
    await recompute(db, { includeSynthetic: false });
    const view = await getExits(db, "evercore");
    expect(view.status).toBe("ok");
    if (view.status !== "ok" || view.destinations.status !== "ok") throw new Error("expected destinations");
    expect(view.destinations.items.map((i) => i.label)).toEqual(["Private Equity Associate"]);
    expect(view.destinations.other).toEqual({ band: "5-9", pct: 35 }); // 5 of 15 people, rounded to 5%
    expect(view.gradSchool).toBeNull(); // 2 people: never shown
  });

  it("counts only verified submissions toward thresholds", async () => {
    await addMany(db, 20, { verified: false, positions: [IB("goldman-sachs"), ["private-equity-associate", "kkr", 2022]] });
    await recompute(db, { includeSynthetic: false });
    expect((await getExits(db, "goldman-sachs")).status).toBe("rolled_up");
  });

  it("reflects a deleted account after the recompute that deletion triggers (§14.6)", async () => {
    const people = await addMany(db, 15, { positions: [IB("evercore"), ["private-equity-associate", "blackstone", 2022]] });
    await recompute(db, { includeSynthetic: false });
    expect((await getExits(db, "evercore")).status).toBe("ok");
    expect(await deleteAccount(db, people[0].userId)).toBe(true);
    await recompute(db, { includeSynthetic: false });
    expect((await getExits(db, "evercore")).status).toBe("rolled_up");
  });

  it("excludes synthetic profiles when asked (production)", async () => {
    await addMany(db, 20, { synthetic: true, positions: [IB("evercore"), ["private-equity-associate", "blackstone", 2022]] });
    expect((await recompute(db, { includeSynthetic: false })).profiles).toBe(0);
    expect((await recompute(db, { includeSynthetic: true })).profiles).toBe(20);
  });

  it("updates school ranks after recompute (F7)", async () => {
    await addMany(db, 6, { school: "university-of-chicago", positions: [IB("evercore")] });
    await addMany(db, 5, { school: "harvard-university", positions: [IB("evercore")] });
    await recompute(db, { includeSynthetic: false });
    let uc = await getSchool(db, "university-of-chicago");
    let hv = await getSchool(db, "harvard-university");
    expect(uc.status === "ok" && [uc.rank, uc.paths]).toEqual([1, { status: "ok", band: "5-9" }]);
    expect(hv.status === "ok" && hv.rank).toBe(2);
    await addMany(db, 2, { school: "harvard-university", positions: [IB("evercore")] });
    await recompute(db, { includeSynthetic: false });
    uc = await getSchool(db, "university-of-chicago");
    hv = await getSchool(db, "harvard-university");
    expect(hv.status === "ok" && hv.rank).toBe(1);
    expect(uc.status === "ok" && uc.rank).toBe(2);
  });

  it("counts the routes people actually took (C4)", async () => {
    await addMany(db, 6, { positions: [IB("evercore"), ["private-equity-associate", "blackstone", 2022]] });
    await addPerson(db, { positions: [["transaction-advisory-associate", "deloitte", 2020], IB("houlihan-lokey"), ["private-equity-associate", "kkr", 2024]] });
    await recompute(db, { includeSynthetic: false });
    const rows = await db.select().from(t.pathCountsAgg).where(eq(t.pathCountsAgg.path, "investment banking analyst|bank|*|* > private equity associate|pe|*|*"));
    expect(rows[0].nVerified).toBe(7);
    const three = await db.select().from(t.pathCountsAgg).where(eq(t.pathCountsAgg.hops, 2));
    expect(three.map((r) => r.nVerified)).toEqual([1]);
  });
});
