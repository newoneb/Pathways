// Career Decision Graph (D-040–D-049): the anonymous snapshot, Career Twins, comparison, campus census,
// satisfaction index, Plan B Radar, tracker, Wrapped, admin entry and CSV import, progressive profiles.
import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import * as t from "../../db/schema";
import { parseAi } from "../../lib/ai";
import { campusReport } from "../../lib/campus";
import { loadCohort, readCohortSnapshot, type Person } from "../../lib/cohort";
import { compareOptions, parseOptions, resolveOptions } from "../../lib/compare";
import type { Db } from "../../lib/db";
import { confirmOwnProfile, createBasicProfile, saveLink } from "../../lib/profile";
import { radar } from "../../lib/radar";
import { recompute } from "../../lib/recompute";
import { commitImport, deleteRecord, gpaToBand, majorToCip, previewImport } from "../../lib/records";
import { dueForReminder, verifyStop, stopLink } from "../../lib/reminders";
import { satisfactionIndex, saveCheckin } from "../../lib/satisfaction";
import { seedDevSchools, seedTaxonomy } from "../../lib/seed";
import { appendToProfile, saveSubmission, validateSubmission } from "../../lib/submit";
import { addApp, benchmark, funnel, eventsFor, listApps, recordOffer, setStage } from "../../lib/tracker";
import { parseTwins, twinsReport } from "../../lib/twins";
import { buildCard, createCard, getCard, revokeCard, wrappedStats } from "../../lib/wrapped";
import { freshDb } from "../helpers/db";
import { addMany, addPerson } from "../helpers/people";

const NOW = new Date("2026-12-01T12:00:00Z");
let db: Db;
let ib: number;
let school: number;

beforeEach(async () => {
  db = (await freshDb()).db as unknown as Db;
  await seedTaxonomy(db);
  await seedDevSchools(db);
  ib = (await db.select().from(t.tracks).where(eq(t.tracks.slug, "investment-banking")))[0].id;
  school = (await db.select().from(t.schools).where(eq(t.schools.slug, "university-of-chicago")))[0].id;
});

async function withCheckins(profileIds: number[], again: string) {
  for (const id of profileIds) await db.insert(t.checkins).values({ profileId: id, recordedMonth: "2026-06", chooseAgain: again, workLife: 2, compSatisfaction: 4 });
}

describe("anonymous cohort snapshot", () => {
  it("holds no user ids, emails or profile ids, and only approved, counted profiles", async () => {
    const people = await addMany(db, 6, { school: "university-of-chicago", gradYear: 2020, positions: [["investment-banking-analyst", "evercore", 2020]], attempt: { track: "investment-banking", outcome: "offer_accepted", nextIndex: 0 } });
    await db.update(t.profiles).set({ reviewStatus: "rejected" }).where(eq(t.profiles.id, people[0].profileId));
    await recompute(db, { now: NOW });
    const rows = await readCohortSnapshot(db);
    expect(rows).toHaveLength(5);
    expect(await db.select().from(t.cohortFacts)).toHaveLength(0); // the old per-person copy is emptied (D-075)
    const text = JSON.stringify(rows);
    for (const p of people) {
      expect(text).not.toContain(p.userId);
      expect(text).not.toMatch(/@/);
    }
    expect(Object.keys(rows[0])).not.toContain("profileId");
  });

  it("changes public numbers only after a recompute", async () => {
    await addMany(db, 5, { gradYear: 2020, positions: [["investment-banking-analyst", "evercore", 2020]] });
    await recompute(db, { now: NOW });
    const before = (await loadCohort(db)).people.length;
    await addPerson(db, { gradYear: 2020, positions: [["investment-banking-analyst", "evercore", 2020]] });
    expect((await loadCohort(db)).people.length).toBe(before);
    await recompute(db, { now: NOW });
    expect((await loadCohort(db)).people.length).toBe(before + 1);
  });
});

describe("Career Twins", () => {
  it("suppresses everything under five verified people and offers only wider matches that reach five", async () => {
    await addMany(db, 4, { school: "university-of-chicago", gradYear: 2019, positions: [["investment-banking-analyst", "evercore", 2019]], attempt: { track: "investment-banking", outcome: "offer_accepted", nextIndex: 0 } });
    await addMany(db, 3, { school: "harvard-university", gradYear: 2019, positions: [["investment-banking-analyst", "evercore", 2019]], attempt: { track: "investment-banking", outcome: "no_offer" } });
    await recompute(db, { now: NOW });
    const cohort = await loadCohort(db);
    const q = parseTwins({ track: String(ib), gpa: "3.7-3.89", sm: "exact", gm: "exact" }, { id: school, name: "University of Chicago", tier: 1 });
    const r = twinsReport(cohort, q, NOW);
    expect(r.reliability.status).toBe("suppressed");
    const { relaxations } = await import("../../lib/twins");
    expect(relaxations(q, cohort).map((x) => x.label)).toContain("Any school");
  });

  it("reports one, three and five year outcomes and ambition vs outcome from the snapshot", async () => {
    await addMany(db, 6, { gradYear: 2018, positions: [["investment-banking-analyst", "evercore", 2018], ["private-equity-associate", "blackstone", 2020]], attempt: { track: "investment-banking", outcome: "offer_accepted", nextIndex: 0 } });
    await addMany(db, 6, { gradYear: 2018, positions: [["transaction-advisory-associate", "deloitte", 2018]], attempt: { track: "investment-banking", outcome: "no_offer", nextIndex: 0 } });
    await recompute(db, { now: NOW });
    const r = twinsReport(await loadCohort(db), parseTwins({ track: String(ib), sm: "any", gm: "any", um: "0" }, null), NOW);
    expect(r.reliability.status).toBe("ok");
    const y3 = r.horizons.find((h) => h.years === 3)!.roles;
    expect(y3.status).toBe("ok");
    expect(r.ambition?.offerRate.status).toBe("ok");
    if (r.ambition?.offerRate.status === "ok") expect(r.ambition.offerRate.pct).toBe(50);
    expect(r.ambition?.afterNoOffer.status).toBe("ok");
  });
});

describe("comparison, campus and satisfaction", () => {
  it("compares employers by what came next and rolls up firms under 15 verified people", async () => {
    await addMany(db, 15, { gradYear: 2018, positions: [["investment-banking-analyst", "evercore", 2018], ["private-equity-associate", "blackstone", 2020]] });
    await addMany(db, 6, { gradYear: 2018, positions: [["consulting-business-analyst", "mckinsey", 2018], ["mba-student", "mba-program", 2020]] });
    await recompute(db, { now: NOW });
    const cohort = await loadCohort(db);
    const opts = await resolveOptions(db, cohort, parseOptions("org:evercore,org:mckinsey,org:<script>"));
    expect(opts.map((o) => o.kind)).toEqual(["org", "type"]); // McKinsey (6 people) rolls up; junk ignored
    const stats = compareOptions(cohort, opts, null);
    expect(stats[0].exits.status).toBe("ok");
    expect(stats[0].yearsBeforeMoving.status === "ok" && stats[0].yearsBeforeMoving.value).toBe(2);
  });

  it("builds a campus census only above the minimum, and a satisfaction index from verified check-ins", async () => {
    const people = await addMany(db, 6, { school: "university-of-chicago", gradYear: 2020, positions: [["investment-banking-analyst", "evercore", 2020]], attempt: { track: "investment-banking", outcome: "offer_accepted", nextIndex: 0 } });
    const few = await addMany(db, 3, { school: "harvard-university", gradYear: 2020, positions: [["investment-banking-analyst", "evercore", 2020]] });
    await withCheckins(people.map((p) => p.profileId), "yes");
    await withCheckins(few.map((p) => p.profileId), "no");
    await recompute(db, { now: NOW });
    const cohort = await loadCohort(db);
    expect(campusReport(cohort, school, null, NOW).reliability.status).toBe("ok");
    const harvard = (await db.select().from(t.schools).where(eq(t.schools.slug, "harvard-university")))[0].id;
    expect(campusReport(cohort, harvard, null, NOW).reliability.status).toBe("suppressed");
    const bySchool = satisfactionIndex(cohort, "school");
    expect(bySchool.map((r) => r.label)).toEqual(["University of Chicago"]); // Harvard has 3: hidden
    const byRole = satisfactionIndex(cohort, "role");
    expect(byRole[0].again).toBe(65); // 6 yes, 3 no → 66.7% → rounded to 5%
  });
});

describe("Plan B Radar and AI parsing", () => {
  it("ranks alternatives from observed pivots", async () => {
    await addMany(db, 6, { gradYear: 2017, positions: [["transaction-advisory-associate", "deloitte", 2017], ["private-equity-associate", "blackstone", 2019]], attempt: { track: "investment-banking", outcome: "no_offer", nextIndex: 0 } });
    await addMany(db, 6, { gradYear: 2017, positions: [["investment-banking-analyst", "evercore", 2017]], attempt: { track: "investment-banking", outcome: "offer_accepted", nextIndex: 0 } });
    await recompute(db, { now: NOW });
    const r = radar(await loadCohort(db), { trackId: ib, outcome: "no_offer", gpaBand: "3.7-3.89", schoolTier: null, interests: [] });
    expect(r.alternatives[0].name).toBe("Private Equity");
    expect(r.alternatives[0].pivotRate.status === "ok" && r.alternatives[0].pivotRate.pct).toBe(100);
  });

  it("keeps only listed tracks and strips percentages from AI text", () => {
    const out = parseAi(JSON.stringify({ alternatives: [{ track: "Private Equity", why: "90% of people love it.", requirements: ["A model test"], skills: ["Valuation"] }, { track: "Made Up", why: "x" }] }), ["Private Equity"]);
    expect(out).toHaveLength(1);
    expect(out[0].why).not.toMatch(/%/);
    expect(parseAi("not json", ["Private Equity"])).toEqual([]);
  });
});

describe("tracker, offers, Wrapped and progressive profiles", () => {
  async function signedInUser(email = "owner@uchicago.edu") {
    const [u] = await db.insert(t.users).values({ email, emailType: "edu", verifiedAt: NOW }).returning({ id: t.users.id });
    return u.id;
  }

  it("records stage history, funnel counts and an offer decision that joins the shared data", async () => {
    const userId = await signedInUser();
    await createBasicProfile(db, userId, { schoolId: school, gradYear: 2027, degreeLevel: "bachelors", majorCip2: "45", gpaBand: "3.7-3.89", attestAdult: true }, NOW);
    const evercore = (await db.select().from(t.orgs).where(eq(t.orgs.slug, "evercore")))[0].id;
    const a = await addApp(db, userId, { orgId: evercore, orgName: "Evercore", trackId: ib, cycleYear: 2026, on: "2026-02-03" });
    await addApp(db, userId, { orgName: "Some Boutique", trackId: ib, cycleYear: 2026, on: "2026-02-04" });
    await setStage(db, userId, a, "first_round", "2026-03-01");
    await setStage(db, userId, a, "offer", "2026-04-01");
    const apps = await listApps(db, userId);
    const f = funnel(apps, await eventsFor(db, userId), apps.map((x) => x.id));
    expect(f).toMatchObject({ applied: 2, firstRounds: 1, offers: 1 });
    await recordOffer(db, userId, a, { decision: "accepted", reasons: ["exit_opportunities", "people"] });
    const [offer] = await db.select().from(t.offers);
    expect(offer).toMatchObject({ decision: "accepted", orgId: evercore });
    expect((await listApps(db, userId)).find((x) => x.id === a)?.stage).toBe("accepted");
    // Someone else can't move this application.
    const other = await signedInUser("other@uchicago.edu");
    await expect(setStage(db, other, a, "rejected")).rejects.toThrow();
  });

  it("puts only chosen fields on a Wrapped card, and a revoked card disappears", async () => {
    const userId = await signedInUser();
    await addApp(db, userId, { orgName: "Evercore", trackId: ib, cycleYear: 2026, on: "2026-02-03", stage: "accepted" });
    const stats = await wrappedStats(db, userId, 2026);
    const card = buildCard(stats, ["applications", "offers"], "ink");
    expect(card.items.map((i) => i.label)).toEqual(["Applications sent", "Offers"]);
    expect(JSON.stringify(card)).not.toContain("Evercore");
    const token = await createCard(db, userId, card);
    expect(await getCard(db, token)).not.toBeNull();
    await revokeCard(db, userId, token);
    expect(await getCard(db, token)).toBeNull();
  });

  it("appends to an existing path instead of creating a second one, and confirms ownership when signed in", async () => {
    const v = validateSubmission({ email: "eli@uchicago.edu", attest13: true, attestAdultOrEnrolled: true, schoolId: school, gradYear: 2024, degreeLevel: "bachelors", majorCip2: "45", gpaBand: "3.7-3.89", interests: [], positions: [{ orgName: "Evercore", roleName: "Investment Banking Analyst", startYear: 2024 }], attempts: [] }, NOW);
    if (!v.ok) throw new Error(v.errors.join());
    const saved = await saveSubmission(db, v.value, { now: NOW });
    await appendToProfile(db, saved.profileId, { gradYear: 2024, positions: [{ orgName: "Blackstone", roleName: "Private Equity Associate", startYear: 2026 }], attempts: [{ trackId: ib, cycleYear: 2023, stageReached: "offer", outcome: "offer_accepted" }], offers: [], originalTrackId: ib });
    expect(await db.select().from(t.profiles)).toHaveLength(1);
    expect(await db.select().from(t.positions).where(eq(t.positions.profileId, saved.profileId))).toHaveLength(2);
    expect(await db.select().from(t.intentions)).toHaveLength(1);
    expect(await confirmOwnProfile(db, saved.userId, saved.profileId, NOW)).toBe(true);
    expect((await db.select().from(t.profiles))[0].verifiedAt).not.toBeNull();
  });

  it("saves check-ins one per month and only accepts site paths as saved links", async () => {
    const people = await addMany(db, 1, { gradYear: 2020, positions: [["investment-banking-analyst", "evercore", 2020]] });
    const pid = people[0].profileId;
    await saveCheckin(db, pid, { positionId: null, chooseAgain: "no", expectations: -1, compSatisfaction: 3, workLife: 1, growth: 4, leaveIntent: "within_year", altTrackId: ib }, NOW);
    await saveCheckin(db, pid, { positionId: null, chooseAgain: "yes", expectations: 9, compSatisfaction: 3, workLife: 1, growth: 4, leaveIntent: "bogus", altTrackId: ib }, NOW);
    const rows = await db.select().from(t.checkins);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ chooseAgain: "yes", expectations: null, leaveIntent: null, altTrackId: null });
    expect(await saveLink(db, people[0].userId, "compare", "x", "https://evil.example")).toBe(false);
    expect(await saveLink(db, people[0].userId, "compare", "x", "/compare?c=org:evercore")).toBe(true);
  });
});

describe("admin data entry and CSV import", () => {
  const header = "email,school,grad_year,degree,major,gpa,original_goal,job1_employer,job1_role,job1_start,job1_end,job1_pay_band,tried_for,tried_year,furthest_stage,outcome,consent_note,evidence_verified";
  it("validates rows, converts GPA to a band, needs consent and refuses duplicates", async () => {
    const csv = [
      header,
      `,University of Chicago,2024,bachelors,Economics,3.55,Investment Banking,Deloitte,Transaction Advisory Associate,2024,,60-100k,Investment Banking,2023,final_round,no_offer,"Agreed on a call, Dec 2026",no`,
      `,University of Chicago,2024,bachelors,Economics,3.55,,Deloitte,Transaction Advisory Associate,2024,,,,,,,,`,
      `,Nowhere University Of Nothing,2024,bachelors,Underwater Basketry,9,,,,,,,,,,,ok fine,no`,
    ].join("\n");
    const rows = await previewImport(db, csv, NOW);
    expect(rows[0].ok).toBe(true);
    expect(rows[0].input?.gpaBand).toBe("3.4-3.69");
    expect(rows[1].ok).toBe(false);
    expect(rows[1].errors.join()).toMatch(/consent_note/);
    expect(rows[2].errors.length).toBeGreaterThan(1);
    const [admin] = await db.insert(t.users).values({ email: "admin@exits.test", emailType: "work", isAdmin: true, verifiedAt: NOW }).returning({ id: t.users.id });
    const done = await commitImport(db, rows, admin.id, NOW);
    expect(done.imported).toBe(1);
    const [p] = await db.select().from(t.profiles).where(eq(t.profiles.id, done.ids[0]));
    expect(p).toMatchObject({ source: "csv", provenance: "founder_entered", reviewStatus: "approved" });
    expect((await db.select().from(t.consents).where(eq(t.consents.profileId, p.id)))[0].evidence).toMatch(/Agreed on a call/);
    // The same person again is caught as a duplicate.
    const again = await previewImport(db, csv.split("\n").slice(0, 2).join("\n"), NOW);
    expect(again[0].duplicateOf).toBe(p.id);
    expect(again[0].ok).toBe(false);
    // Deleting a founder-entered record without an email removes its placeholder user too.
    const userId = p.userId;
    await deleteRecord(db, p.id);
    expect(await db.select().from(t.users).where(eq(t.users.id, userId))).toHaveLength(0);
  });

  it("parses GPA and majors leniently but only into allowed values", () => {
    expect(gpaToBand("3.95")).toBe("3.9+");
    expect(gpaToBand("2.1")).toBe("<3.0");
    expect(gpaToBand("abc")).toBeNull();
    expect(majorToCip("45")).toBe("45");
    expect(majorToCip("nonsense subject")).toBeNull();
  });

  it("counts founder-entered records as verified (D-043) and never reminds placeholders", async () => {
    const people = await addMany(db, 5, { verified: false, gradYear: 2020, positions: [["investment-banking-analyst", "evercore", 2020]] });
    for (const p of people) await db.update(t.profiles).set({ provenance: "founder_entered" }).where(eq(t.profiles.id, p.profileId));
    await recompute(db, { now: NOW });
    const cohort = await loadCohort(db);
    expect(cohort.people.every((p: Person) => p.verified)).toBe(true);
    await db.update(t.users).set({ remindersOptIn: true, createdAt: new Date("2024-01-01") });
    const due = await dueForReminder(db, NOW);
    expect(due.length).toBe(5);
    expect(verifyStop(due[0].id, new URL(stopLink(due[0].id)).searchParams.get("s")!)).toBe(true);
    expect(verifyStop(due[0].id, "0".repeat(32))).toBe(false);
  });
});

describe("benchmarks", () => {
  it("needs five people who tracked the same goal", async () => {
    await recompute(db, { now: NOW });
    expect(benchmark(await loadCohort(db), ib, 1).status).toBe("suppressed");
  });
});
