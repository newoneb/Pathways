// D-053: people can fix and remove parts of their own path, and only their own.
import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import * as t from "../../db/schema";
import type { Db } from "../../lib/db";
import { ownPath, removeFromPath, updateAttempt, updateBasics, updateJobYears, updateOfferDecision } from "../../lib/path-edit";
import { seedDevSchools, seedTaxonomy } from "../../lib/seed";
import { freshDb } from "../helpers/db";
import { addPerson } from "../helpers/people";

const NOW = new Date("2026-12-01T12:00:00Z");
let db: Db;
let me: { userId: string; profileId: number };
let other: { userId: string; profileId: number };

beforeEach(async () => {
  db = (await freshDb()).db as unknown as Db;
  await seedTaxonomy(db);
  await seedDevSchools(db);
  const spec = { school: "university-of-chicago", gradYear: 2024, positions: [["investment-banking-analyst", "evercore", 2024]] as [string, string, number][], attempt: { track: "investment-banking", outcome: "no_offer" } };
  me = await addPerson(db, spec);
  other = await addPerson(db, spec);
});

const firstJob = async (profileId: number) => (await db.select().from(t.positions).where(eq(t.positions.profileId, profileId)))[0];
const firstAttempt = async (profileId: number) => (await db.select().from(t.attempts).where(eq(t.attempts.profileId, profileId)))[0];

describe("editing your own path", () => {
  it("shows your path with names", async () => {
    const path = await ownPath(db, me.userId);
    expect(path?.profile.school).toBe("University of Chicago");
    expect(path?.positions[0]).toMatchObject({ org: "Evercore", start: 2024, end: null, pending: false });
    expect(path?.attempts[0].track).toMatch(/Investment Banking/);
  });

  it("changes job years, with checks", async () => {
    const job = await firstJob(me.profileId);
    expect(await updateJobYears(db, me.userId, job.id, 2023, 2025, NOW)).toEqual({ ok: true });
    expect(await firstJob(me.profileId)).toMatchObject({ startYear: 2023, endYear: 2025 });
    expect((await updateJobYears(db, me.userId, job.id, 2025, 2023, NOW)).ok).toBe(false); // ends before it starts
    expect((await updateJobYears(db, me.userId, job.id, 1900, null, NOW)).ok).toBe(false);
  });

  it("changes how an attempt went, and refuses combinations that contradict each other", async () => {
    const a = await firstAttempt(me.profileId);
    expect(await updateAttempt(db, me.userId, a.id, { cycleYear: 2023, stage: "offer", outcome: "offer_accepted" }, NOW)).toEqual({ ok: true });
    expect(await firstAttempt(me.profileId)).toMatchObject({ stageReached: "offer", outcome: "offer_accepted" });
    expect((await updateAttempt(db, me.userId, a.id, { cycleYear: 2023, stage: "interviewed", outcome: "offer_accepted" }, NOW)).ok).toBe(false);
    expect((await updateAttempt(db, me.userId, a.id, { cycleYear: 2023, stage: "offer", outcome: "no_offer" }, NOW)).ok).toBe(false);
  });

  it("reports a clash with another attempt for the same goal and year instead of failing", async () => {
    const a = await firstAttempt(me.profileId);
    await db.insert(t.attempts).values({ profileId: me.profileId, trackId: a.trackId, cycleYear: 2020, stageReached: "applied", outcome: "no_offer" });
    const r = await updateAttempt(db, me.userId, a.id, { cycleYear: 2020, stage: "applied", outcome: "no_offer" }, NOW);
    expect(r).toEqual({ ok: false, error: expect.stringMatching(/already have an attempt/) });
  });

  it("never touches someone else's rows", async () => {
    const theirs = await firstJob(other.profileId);
    const theirAttempt = await firstAttempt(other.profileId);
    expect((await updateJobYears(db, me.userId, theirs.id, 2010, null, NOW)).ok).toBe(false);
    expect((await updateAttempt(db, me.userId, theirAttempt.id, { cycleYear: 2020, stage: "applied", outcome: "withdrew" }, NOW)).ok).toBe(false);
    expect((await removeFromPath(db, me.userId, "position", theirs.id)).ok).toBe(false);
    expect(await firstJob(other.profileId)).toMatchObject({ id: theirs.id, startYear: 2024 });
    expect(await firstAttempt(other.profileId)).toMatchObject({ outcome: "no_offer" });
  });

  it("removes a job, and the attempt that pointed to it keeps its record", async () => {
    const job = await firstJob(me.profileId);
    const a = await firstAttempt(me.profileId);
    await db.update(t.attempts).set({ nextPositionId: job.id }).where(eq(t.attempts.id, a.id));
    expect(await removeFromPath(db, me.userId, "position", job.id)).toEqual({ ok: true });
    expect(await firstJob(me.profileId)).toBeUndefined();
    expect(await firstAttempt(me.profileId)).toMatchObject({ id: a.id, nextPositionId: null });
  });

  it("changes an offer decision", async () => {
    const [org] = await db.select().from(t.orgs).where(eq(t.orgs.slug, "evercore"));
    const [offer] = await db.insert(t.offers).values({ profileId: me.profileId, orgId: org.id, cycleYear: 2024, decision: "pending" }).returning();
    expect(await updateOfferDecision(db, me.userId, offer.id, "declined")).toEqual({ ok: true });
    expect((await updateOfferDecision(db, me.userId, offer.id, "maybe")).ok).toBe(false);
    expect((await db.select().from(t.offers).where(eq(t.offers.id, offer.id)))[0].decision).toBe("declined");
  });

  it("updates the basics; your own GPA stays required; the school stays unless you pick another", async () => {
    const f = { schoolId: null, keepSchool: true, gradYear: 2025, degreeLevel: "masters", majorCip2: "52", gpaBand: "3.9+" };
    expect(await updateBasics(db, me.userId, f, NOW)).toEqual({ ok: true });
    const [p] = await db.select().from(t.profiles).where(eq(t.profiles.id, me.profileId));
    expect(p).toMatchObject({ gradYear: 2025, degreeLevel: "masters", majorCip2: "52", gpaBand: "3.9+" });
    expect(p.schoolId).not.toBeNull();
    expect((await updateBasics(db, me.userId, { ...f, gpaBand: "unknown" }, NOW)).ok).toBe(false);
    expect((await updateBasics(db, me.userId, { ...f, keepSchool: false, schoolId: 999999 }, NOW)).ok).toBe(false);
  });
});
