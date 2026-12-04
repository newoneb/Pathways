// F1 submission: validation (incl. §14.7 age gates), normalization queue (§15), per-submission
// verification (D-014), anomaly flags (§10).
import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import * as t from "../../db/schema";
import { completeEmailVerification } from "../../lib/auth";
import type { Db } from "../../lib/db";
import { normalizeName } from "../../lib/normalize";
import { getExits } from "../../lib/queries";
import { recompute } from "../../lib/recompute";
import { seedDevSchools, seedTaxonomy } from "../../lib/seed";
import { saveSubmission, validateSubmission } from "../../lib/submit";
import { freshDb } from "../helpers/db";
import { addMany } from "../helpers/people";

const NOW = new Date("2026-12-01T12:00:00Z");
let db: Db;
let ids: { track: number; school: number; role: number };

beforeEach(async () => {
  db = (await freshDb()).db as unknown as Db;
  await seedTaxonomy(db);
  await seedDevSchools(db);
  const [track] = await db.select().from(t.tracks).where(eq(t.tracks.slug, "investment-banking"));
  const [school] = await db.select().from(t.schools).where(eq(t.schools.slug, "university-of-chicago"));
  const [role] = await db.select().from(t.roles).where(eq(t.roles.slug, "investment-banking-analyst"));
  ids = { track: track.id, school: school.id, role: role.id };
});

const good = () => ({
  email: "eli@uchicago.edu",
  attest13: true,
  attestAdultOrEnrolled: true,
  schoolId: ids.school,
  gradYear: 2027,
  degreeLevel: "bachelors",
  majorCip2: "45",
  gpaBand: "3.7-3.89",
  interests: ["deals", "markets"],
  positions: [{ orgName: "Deloitte", groupName: "Transaction Advisory", roleName: "Transaction Advisory Associate", startYear: 2027 }],
  attempts: [{ trackId: ids.track, cycleYear: 2025, stageReached: "final_round", outcome: "no_offer", nextPositionIndex: 0 }],
});

describe("validateSubmission", () => {
  it("accepts a complete submission", () => {
    expect(validateSubmission(good(), NOW).ok).toBe(true);
  });
  it("enforces the age rules (§14.7)", () => {
    const r = validateSubmission({ ...good(), attest13: false, attestAdultOrEnrolled: false }, NOW);
    expect(r.ok).toBe(false);
    expect(!r.ok && r.errors).toEqual(expect.arrayContaining([expect.stringContaining("13"), expect.stringContaining("18+")]));
  });
  it("rejects malformed fields", () => {
    const r = validateSubmission({ ...good(), gpaBand: "3.74", gradYear: 1850, interests: ["juggling"], positions: [], attempts: [] }, NOW);
    expect(!r.ok && r.errors.length).toBeGreaterThanOrEqual(4);
  });
  it("only stores GPA as a band (§14.4)", () => {
    expect(validateSubmission({ ...good(), gpaBand: "3.81" }, NOW).ok).toBe(false);
  });
});

describe("normalizeName (§15)", () => {
  it("matches names and aliases exactly", async () => {
    const gs = await normalizeName(db, "org", "GS");
    const [row] = await db.select().from(t.orgs).where(eq(t.orgs.slug, "goldman-sachs"));
    expect(gs).toMatchObject({ id: row.id, confidence: 1, source: "exact" });
  });
  it("offers trigram candidates for typos and only accepts an LLM pick from them", async () => {
    const [gsRow] = await db.select().from(t.orgs).where(eq(t.orgs.slug, "goldman-sachs"));
    const typo = await normalizeName(db, "org", "Goldmann Sachs");
    expect(typo.candidates[0].id).toBe(gsRow.id);
    const rogue = await normalizeName(db, "org", "Goldmann Sachs", { llm: async () => ({ id: 999999, confidence: 1 }) });
    expect(rogue.source).toBe("trigram");
    const picked = await normalizeName(db, "org", "Goldmann Sachs", { llm: async () => ({ id: gsRow.id, confidence: 0.95 }) });
    expect(picked).toMatchObject({ id: gsRow.id, confidence: 0.95, source: "llm" });
  });
});

describe("saveSubmission", () => {
  it("stores the path, adds unknown employers and queues titles nothing explains (D-055)", async () => {
    const v = validateSubmission({ ...good(), positions: [...good().positions, { orgName: "Zyxwv Holdings", roleName: "Wrangler of Things", startYear: 2028 }] }, NOW);
    if (!v.ok) throw new Error(v.errors.join());
    const r = await saveSubmission(db, v.value, { now: NOW });
    expect(r.queued).toBe(1);
    const positions = await db.select({ org: t.orgs.slug, role: t.roles.slug, group: t.orgGroups.slug }).from(t.positions).innerJoin(t.orgs, eq(t.orgs.id, t.positions.orgId)).innerJoin(t.roles, eq(t.roles.id, t.positions.roleId)).leftJoin(t.orgGroups, eq(t.orgGroups.id, t.positions.orgGroupId)).where(eq(t.positions.profileId, r.profileId));
    expect(positions).toEqual([
      { org: "deloitte", role: "transaction-advisory-associate", group: "transaction-advisory" },
      { org: "zyxwv-holdings", role: "pending-review", group: null },
    ]);
    const queue = await db.select().from(t.normalizationQueue);
    expect(queue.map((q) => q.kind).sort()).toEqual(["role"]);
    const [user] = await db.select().from(t.users).where(eq(t.users.id, r.userId));
    expect(user.attested13PlusAt).not.toBeNull();
    const [attempt] = await db.select().from(t.attempts).where(eq(t.attempts.profileId, r.profileId));
    expect(attempt.outcome).toBe("no_offer");
  });

  it("verifies per submission: a verified email doesn't lend weight to someone else's typed submission (D-014)", async () => {
    const v = validateSubmission(good(), NOW);
    if (!v.ok) throw new Error("invalid");
    const first = await saveSubmission(db, v.value, { now: NOW });
    expect(await completeEmailVerification(db, first.token, NOW)).toBe(first.userId);
    const second = await saveSubmission(db, v.value, { now: NOW }); // same email, never verified
    const [p1] = await db.select().from(t.profiles).where(eq(t.profiles.id, first.profileId));
    const [p2] = await db.select().from(t.profiles).where(eq(t.profiles.id, second.profileId));
    expect(p1.verifiedAt).not.toBeNull();
    expect(p2.verifiedAt).toBeNull();
    // Verifying the newer one replaces the older version.
    await completeEmailVerification(db, second.token, NOW);
    expect((await db.select().from(t.profiles).where(eq(t.profiles.userId, first.userId))).map((p) => p.id)).toEqual([second.profileId]);
  });

  it("flags anomalies and keeps flagged profiles out of aggregates (§10)", async () => {
    await addMany(db, 14, { positions: [["investment-banking-analyst", "evercore", 2020]] });
    const odd = validateSubmission({ ...good(), positions: Array.from({ length: 4 }, () => ({ orgId: null, orgName: "Evercore", roleName: "Investment Banking Analyst", startYear: 2027 })), attempts: [] }, NOW);
    if (!odd.ok) throw new Error(odd.errors.join());
    const r = await saveSubmission(db, odd.value, { now: NOW });
    expect(r.flagged).toBe(true);
    await completeEmailVerification(db, r.token, NOW);
    await recompute(db, { includeSynthetic: false });
    expect((await getExits(db, "evercore")).status).toBe("rolled_up"); // 14 + flagged one stays under 15
  });
});

describe("launch-play tags on new paths (D-072)", () => {
  it("stores the tag the submit route passes, and never one sent with the form", async () => {
    const v = validateSubmission({ ...good(), via: "qr" }, NOW);
    if (!v.ok) throw new Error("expected a valid submission");
    expect(v.value.via).toBeUndefined();
    const r = await saveSubmission(db, { ...v.value, via: "club" }, { now: NOW });
    const [p] = await db.select({ via: t.profiles.via }).from(t.profiles).where(eq(t.profiles.id, r.profileId));
    expect(p.via).toBe("club");
  });
});
