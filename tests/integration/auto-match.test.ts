// D-055: employers not in the directory are added automatically (kept out of public search), titles are
// matched by rule, and the old review queue clears in one go.
import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import * as t from "../../db/schema";
import { autoResolveQueue } from "../../lib/auto-match";
import type { Db } from "../../lib/db";
import { normalizeName } from "../../lib/normalize";
import { orgKey, orgTypeFromIndustry, orgTypeFromName, roleFromTitle } from "../../lib/roles";
import { search } from "../../lib/search";
import { seedDevSchools, seedTaxonomy } from "../../lib/seed";
import { saveSubmission, validateSubmission, type EntryMeta } from "../../lib/submit";
import { freshDb } from "../helpers/db";

const NOW = new Date("2026-12-01T12:00:00Z");
let db: Db;
beforeEach(async () => {
  db = (await freshDb()).db as unknown as Db;
  await seedTaxonomy(db);
  await seedDevSchools(db);
});

const base = { attest13: true, attestAdultOrEnrolled: true, schoolId: null, gradYear: 2022, degreeLevel: "bachelors", majorCip2: "45", gpaBand: "3.7-3.89", interests: [], attempts: [] };
async function save(email: string, positions: Record<string, unknown>[], entry?: EntryMeta) {
  const v = validateSubmission({ ...base, email, positions }, NOW, { gpaOptional: true });
  if (!v.ok) throw new Error(v.errors.join());
  return saveSubmission(db, v.value, { now: NOW, entry });
}
const rowOf = async (profileId: number) =>
  (await db.select({ org: t.orgs.name, orgType: t.orgs.type, orgSource: t.orgs.source, role: t.roles.slug }).from(t.positions).innerJoin(t.orgs, eq(t.orgs.id, t.positions.orgId)).innerJoin(t.roles, eq(t.roles.id, t.positions.roleId)).where(eq(t.positions.profileId, profileId)))[0];

describe("title rules", () => {
  it("map common titles, and generic ones by the kind of employer", () => {
    expect(roleFromTitle("Co-Founder & Lead Engineer", null)).toBe("founder");
    expect(roleFromTitle("Interim Chief Financial Officer", null)).toBe("chief-financial-officer");
    expect(roleFromTitle("Non Executive Director", null)).toBe("board-member");
    expect(roleFromTitle("Analyst, Credit Investments", null)).toBe("credit-investment-analyst");
    expect(roleFromTitle("Head of Strategy and Bizops", null)).toBe("strategy-and-operations-lead");
    expect(roleFromTitle("Associate", "pe")).toBe("private-equity-associate");
    expect(roleFromTitle("Associate", "bank")).toBe("investment-banking-associate");
    expect(roleFromTitle("Partner", "vc")).toBe("venture-capital-partner");
    expect(roleFromTitle("Senior Research Analyst", "hf")).toBe("hedge-fund-analyst");
    expect(roleFromTitle("Managing Director", null)).toBe("managing-director");
    expect(roleFromTitle("Growth & Revenue", null)).toBeNull();
  });

  it("type new employers from an industry label or their name, and compare names without legal suffixes", () => {
    expect(orgTypeFromIndustry("Investment Banking", "Somebank")).toBe("bank");
    expect(orgTypeFromIndustry("Venture Capital & Private Equity", "Seedling Ventures")).toBe("vc");
    expect(orgTypeFromIndustry("Venture Capital & Private Equity", "Quiet Hill Partners")).toBe("pe");
    expect(orgTypeFromName("Dane Capital Management, LLC")).toBe("hf");
    expect(orgTypeFromName("Double Eagle Acquisition Corp")).toBe("corp");
    expect(orgTypeFromName("Psi Capital")).toBe("other");
    expect(orgKey("Cowen Inc.")).toBe(orgKey("Cowen"));
    expect(orgKey("Evercore Partners")).toBe("evercore");
  });
});

describe("automatic matching on save", () => {
  it("adds an unknown employer instead of queueing it, and keeps it out of public search", async () => {
    const saved = await save("a@uchicago.edu", [{ orgName: "Brightwater Widgets Inc.", roleName: "Associate", startYear: 2022 }]);
    expect(saved.queued).toBe(0);
    expect(await rowOf(saved.profileId)).toMatchObject({ org: "Brightwater Widgets Inc.", orgType: "corp", orgSource: "auto", role: "associate" });
    const hits = await search(db, "Brightwater", ["org"]);
    expect(hits.some((h) => h.label.startsWith("Brightwater"))).toBe(false);
    // Typed again, it's the same employer, not a second one.
    const again = await save("b@uchicago.edu", [{ orgName: "Brightwater Widgets", roleName: "Analyst", startYear: 2022 }]);
    const [first, second] = [await rowOf(saved.profileId), await rowOf(again.profileId)];
    expect(second.org).toBe(first.org);
  });

  it("matches a directory employer with a legal suffix, and reads a generic title in light of it", async () => {
    const r = await normalizeName(db, "org", "Evercore Partners");
    expect(r).toMatchObject({ source: "exact" });
    const saved = await save("c@uchicago.edu", [{ orgName: "Evercore Inc.", roleName: "Associate", startYear: 2022 }]);
    expect(await rowOf(saved.profileId)).toMatchObject({ org: "Evercore", role: "investment-banking-associate" });
  });

  it("lets an admin import's industry label set a new employer's kind, but not a self-submission's", async () => {
    const admin: EntryMeta = { source: "enrichment", provenance: "founder_entered", reviewStatus: "approved", enteredBy: null, consentEvidence: "test" };
    const imported = await save("contributor-1@founder-entered.invalid", [{ orgName: "Quiet Hill Partners", roleName: "Associate", startYear: 2022, orgTypeHint: "pe" }], admin);
    expect(await rowOf(imported.profileId)).toMatchObject({ orgType: "pe", role: "private-equity-associate" });
    const self = await save("d@uchicago.edu", [{ orgName: "Loud Valley Holdings Co", roleName: "Associate", startYear: 2022, orgTypeHint: "pe" }]);
    expect((await rowOf(self.profileId)).orgType).not.toBe("pe");
  });

  it("still queues a title no rule explains", async () => {
    const saved = await save("e@uchicago.edu", [{ orgName: "Evercore", roleName: "Growth & Revenue", startYear: 2022 }]);
    expect(saved.queued).toBe(1);
  });
});

describe("clearing the old review queue", () => {
  it("adds the employers, matches the titles and fixes the jobs; leaves only what has no answer", async () => {
    // Positions saved the old way: pointing at the placeholder, with names in the queue.
    const saved = await save("f@uchicago.edu", [{ orgName: "Evercore", roleName: "Investment Banking Analyst", startYear: 2022 }]);
    const [pos] = await db.select().from(t.positions).where(eq(t.positions.profileId, saved.profileId));
    const [pending] = await db.select({ id: t.orgs.id }).from(t.orgs).where(eq(t.orgs.slug, "pending-review"));
    const [pendingRole] = await db.select({ id: t.roles.id }).from(t.roles).where(eq(t.roles.slug, "pending-review"));
    await db.update(t.positions).set({ orgId: pending.id, roleId: pendingRole.id }).where(eq(t.positions.id, pos.id));
    await db.insert(t.normalizationQueue).values([
      { kind: "org", rawText: "Dane Capital Management, LLC", positionId: pos.id, candidates: [] },
      { kind: "role", rawText: "Senior Research Analyst", positionId: pos.id, candidates: [] },
      { kind: "role", rawText: "Growth & Revenue", positionId: pos.id, candidates: [] },
    ]);
    const done = await autoResolveQueue(db);
    expect(done).toEqual({ orgs: 1, roles: 1, left: 1 });
    expect(await rowOf(saved.profileId)).toMatchObject({ org: "Dane Capital Management, LLC", orgType: "hf", role: "hedge-fund-analyst" });
  });
});
