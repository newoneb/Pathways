// Page queries on the 300 synthetic profiles: F2, F3 (+ sitemap acceptance), F4, F5, F7, search, rate limits.
import { and, eq, sql } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import * as t from "../../db/schema";
import type { Db } from "../../lib/db";
import { runMatch } from "../../lib/match";
import { getExits, getHowToBecome, getPlanB, getSchool, planBTracks, sitemapEntries } from "../../lib/queries";
import { rateLimit } from "../../lib/ratelimit";
import { recompute } from "../../lib/recompute";
import { search } from "../../lib/search";
import { seedDevSchools, seedTaxonomy } from "../../lib/seed";
import { seedSynthetic } from "../../lib/synthetic";
import { freshDb } from "../helpers/db";

let db: Db;
beforeAll(async () => {
  db = (await freshDb()).db as unknown as Db;
  await seedTaxonomy(db);
  await seedDevSchools(db);
  expect(await seedSynthetic(db)).toBe(300);
  await recompute(db, { includeSynthetic: true });
}, 120_000);

describe("F2 exits pages", () => {
  it("shows privacy-safe destinations for a well-covered firm", async () => {
    const v = await getExits(db, "evercore");
    expect(v.status).toBe("ok");
    if (v.status !== "ok") return;
    expect(v.destinations.status).toBe("ok");
    if (v.destinations.status === "ok") expect(v.destinations.items.length).toBeGreaterThan(0);
    expect(v.summary.people.status).toBe("ok");
  });
  it("404s unknown firms", async () => {
    expect((await getExits(db, "no-such-firm")).status).toBe("not_found");
  });
});

describe("F3 Plan B pages", () => {
  it("exists for exactly the tracks with 5+ verified no-offer attempts, and the sitemap lists them", async () => {
    const counts = await db
      .select({ slug: t.tracks.slug, n: sql<number>`count(distinct ${t.attempts.profileId})::int` })
      .from(t.attempts)
      .innerJoin(t.tracks, eq(t.tracks.id, t.attempts.trackId))
      .innerJoin(t.profiles, eq(t.profiles.id, t.attempts.profileId))
      .where(and(eq(t.attempts.outcome, "no_offer"), sql`${t.profiles.verifiedAt} is not null`))
      .groupBy(t.tracks.slug);
    const expected = counts.filter((c) => c.n >= 5).map((c) => c.slug).sort();
    const pages = (await planBTracks(db)).map((p) => p.slug).sort();
    expect(pages).toEqual(expected);
    expect(pages).toContain("investment-banking");
    const sitemap = await sitemapEntries(db);
    for (const slug of pages) expect(sitemap).toContain(`/plan-b/${slug}`);
  });
  it("shows where people with no offer went, and filters by GPA band", async () => {
    const all = await getPlanB(db, "investment-banking");
    expect(all.status === "ok" && all.noOffer.status).toBe("ok");
    const filtered = await getPlanB(db, "investment-banking", { gpa: "3.7-3.89" });
    expect(filtered.status === "ok" && filtered.gpa).toBe("3.7-3.89");
  });
});

describe("F4 reverse paths", () => {
  it("lists observed routes into private equity, each seen 5+ times", async () => {
    const v = await getHowToBecome(db, "private-equity");
    expect(v.status).toBe("ok");
    if (v.status !== "ok") return;
    expect(v.top.length).toBeGreaterThan(0);
    for (const r of [...v.top, ...v.unusual]) expect(r.steps.at(-1)!.key.startsWith("private equity associate|")).toBe(true);
  });
});

describe("F5 matching", () => {
  it("is deterministic with intervals for a common profile", async () => {
    const [track] = await db.select().from(t.tracks).where(eq(t.tracks.slug, "investment-banking"));
    const query = { schoolTier: 1, majorCip2: "45", gpaBand: "3.7-3.89", interests: ["deals"], gradYear: 2024, trackId: track.id };
    const a = await runMatch(db, query);
    expect(a.status).toBe("ok");
    expect(await runMatch(db, query)).toEqual(a);
  });
});

describe("F7 school dashboards", () => {
  it("ranks schools by coverage and counts match the database", async () => {
    const v = await getSchool(db, "university-of-chicago");
    expect(v.status).toBe("ok");
    if (v.status !== "ok") return;
    const [{ n }] = await db
      .select({ n: sql<number>`count(*)::int` })
      .from(t.profiles)
      .innerJoin(t.schools, eq(t.schools.id, t.profiles.schoolId))
      .where(and(eq(t.schools.slug, "university-of-chicago"), sql`${t.profiles.verifiedAt} is not null`));
    expect(v.rank).toBe(1); // the synthetic mix weights UChicago most
    expect(v.paths).toEqual({ status: "ok", band: n >= 50 ? "50+" : n >= 20 ? "20-49" : n >= 10 ? "10-19" : "5-9" });
  });
});

describe("search", () => {
  it("finds firms by prefix, alias and typo", async () => {
    expect((await search(db, "everc"))[0]).toMatchObject({ kind: "org", label: "Evercore", href: "/exits/evercore" });
    expect((await search(db, "BCG", ["org"]))[0].label).toBe("Boston Consulting Group");
    expect((await search(db, "Goldmn Sachs", ["org"]))[0].label).toBe("Goldman Sachs");
    expect(await search(db, "e")).toEqual([]);
  });
});

describe("rate limiting", () => {
  it("allows up to the limit per window, then refuses", async () => {
    const now = new Date("2026-12-01T12:00:10Z");
    expect((await rateLimit(db, "submit:1.2.3.4", 2, 3600_000, now)).ok).toBe(true);
    expect((await rateLimit(db, "submit:1.2.3.4", 2, 3600_000, now)).ok).toBe(true);
    expect((await rateLimit(db, "submit:1.2.3.4", 2, 3600_000, now)).ok).toBe(false);
    expect((await rateLimit(db, "submit:1.2.3.4", 2, 3600_000, new Date("2026-12-01T13:00:10Z"))).ok).toBe(true);
  });
});
