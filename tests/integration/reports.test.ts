// D-061 to D-065: named groups instead of "Other paths, combined", the shareable Plan B report,
// the "did this change your plans?" answers, and the milestones page.
import { eq, inArray } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import * as t from "../../db/schema";
import type { Db } from "../../lib/db";
import { cleanFeedback, feedbackSummary, saveFeedback } from "../../lib/feedback";
import { milestones, weekStart } from "../../lib/milestones";
import { getPlanB } from "../../lib/queries";
import { recompute } from "../../lib/recompute";
import { cardRows, loadPlanBReport } from "../../lib/report";
import { seedDevSchools, seedTaxonomy } from "../../lib/seed";
import { freshDb } from "../helpers/db";
import { addMany } from "../helpers/people";

let db: Db;
beforeEach(async () => {
  db = (await freshDb()).db as unknown as Db;
  await seedTaxonomy(db);
  await seedDevSchools(db);
});

/** People who tried for investment banking, got no offer, and took the given first job. */
const missedIb = (count: number, school: string, role: string, org: string) =>
  addMany(db, count, { school, positions: [[role, org, 2022]], attempt: { track: "investment-banking", outcome: "no_offer", nextIndex: 0 } });

describe("Plan B page: rare destinations get a name (D-062)", () => {
  it("groups hedge fund and trading roles once together they reach five", async () => {
    await missedIb(6, "harvard-university", "private-equity-associate", "blackstone");
    await missedIb(3, "harvard-university", "hedge-fund-analyst", "citadel");
    await missedIb(2, "harvard-university", "quantitative-trader", "jane-street");
    await recompute(db);
    const view = await getPlanB(db, "investment-banking");
    expect(view.status).toBe("ok");
    if (view.status !== "ok" || view.noOffer.status !== "ok") throw new Error("expected a breakdown");
    const labels = view.noOffer.items.map((i) => i.label);
    expect(labels).toContain("Hedge funds and trading");
    expect(labels.some((l) => /combined/i.test(l))).toBe(false);
  });
});

describe("Plan B report (D-063)", () => {
  it("falls back to similar schools until the school has five, then unlocks it", async () => {
    await missedIb(3, "university-of-chicago", "corporate-development-associate", "google");
    await missedIb(2, "harvard-university", "assistant-brand-manager", "google");
    await missedIb(2, "harvard-university", "real-estate-analyst", "blackstone");
    await recompute(db);
    let view = await loadPlanBReport(db, "university-of-chicago", "investment-banking");
    if (view.status !== "ok") throw new Error("not found");
    expect(view.report.scope).toBe("tier");
    expect(view.report.unlocked).toBe(false);
    // Corporate development (3) and brand management (2) are each under five, so they're shown together one level up.
    expect(cardRows(view.report.instead).map((r) => r.label)).toEqual(["Corporate roles"]);

    await missedIb(2, "university-of-chicago", "fpa-analyst", "google");
    await recompute(db);
    view = await loadPlanBReport(db, "university-of-chicago", "investment-banking");
    if (view.status !== "ok") throw new Error("not found");
    expect(view.report.scope).toBe("school");
    expect(view.report.unlocked).toBe(true);
    // All five went into corporate finance and strategy, so it's one 100% row.
    expect(cardRows(view.report.instead)).toEqual([{ label: "Corporate finance and strategy", pct: 100 }]);
  });

  it("says not found for an unknown school or goal, and shows nothing under five people", async () => {
    expect((await loadPlanBReport(db, "nowhere", "investment-banking")).status).toBe("not_found");
    expect((await loadPlanBReport(db, "all", "nothing")).status).toBe("not_found");
    await missedIb(2, "university-of-chicago", "fpa-analyst", "google");
    await recompute(db);
    const view = await loadPlanBReport(db, "all", "investment-banking");
    expect(view.status === "ok" && view.report.instead.status).toBe("suppressed");
    expect(view.status === "ok" && cardRows(view.report.instead)).toEqual([]);
  });
});

describe("decision feedback (D-064)", () => {
  it("keeps only known answers and page kinds, trims notes, and stores nothing about the person", async () => {
    expect(cleanFeedback({ answer: "maybe" })).toBeNull();
    expect(cleanFeedback({ answer: "changed", page: "<script>", note: "  will try   corp dev  " })).toEqual({ page: "other", answer: "changed", note: "will try corp dev" });
    expect(cleanFeedback({ answer: "no", page: "report:investment-banking", note: "" })).toEqual({ page: "report:investment-banking", answer: "no", note: null });
    expect(cleanFeedback({ answer: "confirmed", note: "x".repeat(900) })!.note).toHaveLength(500);
    await saveFeedback(db, { page: "twins", answer: "changed", note: "Applying to boutiques too" });
    await saveFeedback(db, { page: "twins", answer: "no", note: null });
    const s = await feedbackSummary(db);
    expect([s.changed, s.confirmed, s.no]).toEqual([1, 0, 1]);
    expect(Object.keys(s.latest[0]).sort()).toEqual(["answer", "createdAt", "id", "note", "page"]);
  });
});

describe("milestones (D-065)", () => {
  it("counts contributors, unsuccessful histories, communities and tracker retention", async () => {
    await missedIb(5, "university-of-chicago", "fpa-analyst", "google");
    const now = new Date("2026-12-03T12:00:00Z");
    const [u] = await db.insert(t.users).values({ email: "tracker@uchicago.edu", emailType: "edu", verifiedAt: now }).returning({ id: t.users.id });
    // Active two weeks ago and last week: retained.
    const twoAgo = new Date(weekStart(now).getTime() - 10 * 864e5);
    const last = new Date(weekStart(now).getTime() - 3 * 864e5);
    await db.insert(t.applications).values({ userId: u.id, orgName: "Evercore", cycleYear: 2028, createdAt: twoAgo, updatedAt: twoAgo });
    await db.insert(t.applications).values({ userId: u.id, orgName: "Lazard", cycleYear: 2028, createdAt: last, updatedAt: last });
    const m = await milestones(db, now);
    const get = (k: string) => m.list.find((x) => x.key === k)!.value;
    expect(get("contributors")).toBe(5);
    expect(get("unsuccessful")).toBe(5);
    expect(get("applications")).toBe(2);
    expect(get("retention")).toBe(100);
    expect(get("organic")).toBe(100);
    expect(get("communities")).toBe(1);
  });

  it("breaks verified contributors down by the tagged link that first brought them (D-072)", async () => {
    await missedIb(6, "university-of-chicago", "fpa-analyst", "google");
    const ids = (await db.select({ id: t.profiles.id }).from(t.profiles).orderBy(t.profiles.id)).map((r) => r.id);
    await db.update(t.profiles).set({ via: "club" }).where(inArray(t.profiles.id, ids.slice(0, 3)));
    await db.update(t.profiles).set({ via: "qr" }).where(eq(t.profiles.id, ids[3]));
    const m = await milestones(db, new Date("2026-12-03T12:00:00Z"));
    expect(m.sources.map((x) => [x.tag, x.total])).toEqual([["club", 3], [null, 2], ["qr", 1]]);
    expect(m.sources.find((x) => x.tag === "club")!.label).toBe("Club invite links");
    expect(m.sources.find((x) => x.tag === null)!.label).toMatch(/^No tag/);
  });

  it("weeks start on Monday", () => {
    expect(weekStart(new Date("2026-12-03T12:00:00Z")).toISOString()).toBe("2026-11-30T00:00:00.000Z");
    expect(weekStart(new Date("2026-11-30T00:00:00Z")).toISOString()).toBe("2026-11-30T00:00:00.000Z");
  });
});
