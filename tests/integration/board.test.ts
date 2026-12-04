// D-056 to D-059: live board, firm alerts, clubs, and free-text goals and majors.
import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import * as t from "../../db/schema";
import { dueDigests, digestText, addAlert } from "../../lib/alerts";
import { board, buildStageFacts, currentCycle, savePosting, trackFromBoard } from "../../lib/board";
import { clubReport, createClub, joinClub, memberBand } from "../../lib/clubs";
import { loadCohort } from "../../lib/cohort";
import type { Db } from "../../lib/db";
import { majorSuggestions, majorToCip } from "../../lib/majors";
import { recompute } from "../../lib/recompute";
import { seedDevSchools, seedTaxonomy } from "../../lib/seed";
import { matchTrack } from "../../lib/track-match";
import { safeNext } from "../../lib/verify";
import { freshDb } from "../helpers/db";
import { addPerson } from "../helpers/people";

const NOW = new Date("2026-12-03T15:00:00Z");
const CYCLE = 2028;
let db: Db;
let evercore: number;
let admin: string;

beforeEach(async () => {
  db = (await freshDb()).db as unknown as Db;
  await seedTaxonomy(db);
  await seedDevSchools(db);
  evercore = (await db.select().from(t.orgs).where(eq(t.orgs.slug, "evercore")))[0].id;
  [{ id: admin }] = await db.insert(t.users).values({ email: "admin@exits.test", emailType: "work", isAdmin: true, verifiedAt: NOW }).returning({ id: t.users.id });
});

let n = 0;
async function student(verified = true) {
  const [u] = await db.insert(t.users).values({ email: `s${n++}@uchicago.edu`, emailType: "edu", verifiedAt: verified ? NOW : null }).returning({ id: t.users.id });
  return u.id;
}
/** A tracked application with stage history: [stage, date][]. */
async function track(userId: string, orgId: number, history: [string, string][]) {
  const last = history[history.length - 1];
  const [a] = await db.insert(t.applications).values({ userId, orgId, orgName: "x", cycleYear: CYCLE, stage: last[0] as never, stageOn: last[1] }).returning({ id: t.applications.id });
  for (const [stage, on] of history) await db.insert(t.applicationEvents).values({ applicationId: a.id, stage: stage as never, occurredOn: on });
}

describe("currentCycle", () => {
  it("is the summer after next from August, the next summer before", () => {
    expect(currentCycle(new Date("2026-12-03"))).toBe(2028);
    expect(currentCycle(new Date("2027-03-01"))).toBe(2028);
    expect(currentCycle(new Date("2027-08-15"))).toBe(2029);
  });
});

describe("live board", () => {
  it("shows student updates only at five people, by month, and counts each person once", async () => {
    for (let i = 0; i < 4; i++) await track(await student(), evercore, [["applied", "2026-11-02"], ["final_round", "2026-12-01"]]);
    await track(await student(false), evercore, [["applied", "2026-11-02"], ["final_round", "2026-12-01"]]); // unverified: never counts
    await recompute(db, { now: NOW });
    let [row] = await board(db, CYCLE, { today: "2026-12-03" });
    expect(row).toBeUndefined(); // 4 verified trackers, no posting: not on the board

    const fifth = await student();
    await track(fifth, evercore, [["applied", "2026-11-10"], ["final_round", "2026-12-02"], ["offer", "2026-12-03"]]);
    await recompute(db, { now: NOW });
    [row] = await board(db, CYCLE, { today: "2026-12-03" });
    expect(row.org.name).toBe("Evercore");
    expect(row.tracking).toBe("5-9");
    expect(row.stages.map((s) => s.stage)).toEqual(["applied", "final_round"]); // 1 offer: hidden
    expect(row.stages.find((s) => s.stage === "final_round")?.peakMonth).toBe("December"); // this year: no year shown
    const facts = await buildStageFacts(db);
    expect(Object.keys(facts[0])).not.toContain("userId");
  });

  it("an offer implies the person applied, even if they never logged it", async () => {
    for (let i = 0; i < 5; i++) await track(await student(), evercore, [["offer", "2026-12-01"]]);
    await recompute(db, { now: NOW });
    const [row] = await board(db, CYCLE, { today: "2026-12-03" });
    expect(row.stages.map((s) => s.stage)).toEqual(["applied", "offer"]);
  });

  it("lists postings, closes them after the deadline, and filters by field and name", async () => {
    const ib = (await db.select().from(t.tracks).where(eq(t.tracks.slug, "investment-banking")))[0].id;
    expect(await savePosting(db, admin, { orgName: "Evercore", orgId: evercore, trackId: ib, cycleYear: CYCLE, title: "2028 Summer Analyst", status: "open", deadline: "2026-12-14", url: "https://example.com/apply" })).toMatchObject({ ok: true });
    const added = await savePosting(db, admin, { orgName: "Northwind Capital Partners", cycleYear: CYCLE, title: "Summer Analyst", status: "open", deadline: "2026-11-15" });
    expect(added.ok).toBe(true); // a firm not in the directory is added
    expect((await savePosting(db, admin, { orgName: "Evercore", cycleYear: CYCLE, title: "x", status: "maybe" })).ok).toBe(false);
    expect((await savePosting(db, admin, { orgName: "Evercore", cycleYear: CYCLE, title: "x", status: "open", url: "javascript:alert(1)" })).ok).toBe(false);

    const rows = await board(db, CYCLE, { today: "2026-12-03" });
    expect(rows.map((r) => [r.org.name, r.postings[0].status])).toEqual([["Evercore", "open"], ["Northwind Capital Partners", "closed"]]);
    expect((await board(db, CYCLE, { today: "2026-12-03", field: "banking" })).map((r) => r.org.name)).toEqual(["Evercore"]);
    expect((await board(db, CYCLE, { today: "2026-12-03", q: "north" })).map((r) => r.org.name)).toEqual(["Northwind Capital Partners"]);
  });

  it("tracking from the board adds the firm once", async () => {
    const me = await student();
    expect(await trackFromBoard(db, me, evercore, CYCLE)).toBe("added");
    expect(await trackFromBoard(db, me, evercore, CYCLE)).toBe("already");
    const apps = await db.select().from(t.applications).where(eq(t.applications.userId, me));
    expect(apps).toHaveLength(1);
    expect(apps[0]).toMatchObject({ orgId: evercore, cycleYear: CYCLE, stage: "interested" });
  });
});

describe("firm alerts", () => {
  it("emails when a followed firm opens, and once more three days before it closes", async () => {
    const me = await student();
    await addAlert(db, me, evercore);
    await db.update(t.alerts).set({ createdAt: new Date("2026-12-01T00:00:00Z") });
    expect((await dueDigests(db, NOW)).size).toBe(0); // nothing posted yet

    await db.insert(t.postings).values({ orgId: evercore, cycleYear: CYCLE, title: "2028 Summer Analyst", status: "open", deadline: "2026-12-20", updatedAt: new Date("2026-12-02T00:00:00Z") });
    const first = await dueDigests(db, NOW);
    expect(first.get(me)?.items).toEqual([expect.objectContaining({ org: "Evercore", kind: "opened" })]);
    await db.update(t.alerts).set({ lastSentAt: NOW });
    expect((await dueDigests(db, new Date("2026-12-10T15:00:00Z"))).size).toBe(0); // no news

    const soon = new Date("2026-12-18T15:00:00Z");
    const closing = await dueDigests(db, soon);
    expect(closing.get(me)?.items).toEqual([expect.objectContaining({ kind: "closing", deadline: "2026-12-20" })]);
    await db.update(t.alerts).set({ lastSentAt: soon });
    expect((await dueDigests(db, new Date("2026-12-19T15:00:00Z"))).size).toBe(0); // only once
    expect((await dueDigests(db, new Date("2026-12-21T15:00:00Z"))).size).toBe(0); // closed

    const { subject, text } = digestText(closing.get(me)!.items, "https://x.test/stop");
    expect(subject).toBe("Evercore closing soon");
    expect(text).toContain("https://x.test/stop");
  });
});

describe("clubs", () => {
  it("creates a club with an invite link, lets members join, and reports only at five members with paths", async () => {
    const leader = await student();
    const made = await createClub(db, leader, "TAMID Group", null);
    expect(made).toMatchObject({ ok: true, slug: "tamid-group" });
    const [club] = await db.select().from(t.clubs);
    expect(club.inviteCode).toMatch(/^[a-z0-9]{8}$/);
    // The same club again is the existing page, not a second one (D-069).
    expect(await createClub(db, leader, "Tamid", null)).toMatchObject({ ok: false, existing: "tamid-group" });

    const spec = { school: "university-of-chicago", gradYear: 2024, positions: [["investment-banking-analyst", "evercore", 2024]] as [string, string, number][] };
    for (let i = 0; i < 4; i++) expect(await joinClub(db, (await addPerson(db, spec)).userId, club.inviteCode)).toMatchObject({ slug: "tamid-group" });
    expect(await joinClub(db, leader, "nosuchco")).toBeNull();
    expect(await memberBand(db, club.id)).toBe("5-9"); // leader + 4
    await recompute(db, { now: NOW });
    expect(clubReport(await loadCohort(db), club.id).reliability.status).toBe("suppressed"); // 4 with paths

    await joinClub(db, (await addPerson(db, spec)).userId, club.inviteCode);
    await recompute(db, { now: NOW });
    const report = clubReport(await loadCohort(db), club.id);
    expect(report.reliability.status).toBe("ok");
    expect(report.employers.status).toBe("ok");
  });
});

describe("free-text goals and majors", () => {
  const tracks = [
    { id: 1, name: "Investment Banking", slug: "investment-banking" }, { id: 2, name: "Private Equity", slug: "private-equity" },
    { id: 3, name: "Law School", slug: "law-school" }, { id: 4, name: "Management Consulting", slug: "management-consulting" },
  ];
  it("files a typed goal under a path", () => {
    expect(matchTrack("PE", tracks)?.name).toBe("Private Equity");
    expect(matchTrack("banking at Goldman", tracks)?.name).toBe("Investment Banking");
    expect(matchTrack("MBB", tracks)?.name).toBe("Management Consulting");
    expect(matchTrack("become a lawyer", tracks)?.name).toBe("Law School");
    expect(matchTrack("investment banking", tracks)?.name).toBe("Investment Banking");
    expect(matchTrack("astronaut", tracks)).toBeNull();
  });
  it("files a typed major under a family, and suggests as you type", () => {
    expect(majorToCip("Econ")).toBe("45");
    expect(majorToCip("art history")).toBe("50");
    expect(majorToCip("computer science")).toBe("11");
    expect(majorSuggestions("econ").map((s) => s.label)).toContain("Economics");
  });
  it("lets sign-in links return to the board or a club invite, and nowhere else", () => {
    expect(safeNext("/live")).toBe("/live");
    expect(safeNext("/c/abc12345")).toBe("/c/abc12345");
    expect(safeNext("/c/../admin")).toBe("/account?verified=1");
    expect(safeNext("https://evil.example/live")).toBe("/account?verified=1");
  });
});
