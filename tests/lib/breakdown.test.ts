// D-076: fields with employers and roles inside, and the privacy rules that keep every remainder safe.
import { describe, expect, it } from "vitest";
import { employerKey, fieldBreakdown, isPlaceholderOrg, type MoveCell, type NamedOrg, pickShown } from "../../lib/breakdown";
import { moveField } from "../../lib/rollup";

const orgs = new Map<number, NamedOrg>([
  [1, { id: 1, name: "KKR", slug: "kkr", type: "pe" }],
  [2, { id: 2, name: "Blackstone", slug: "blackstone", type: "pe" }],
  [3, { id: 3, name: "Google", slug: "google", type: "tech" }],
  [4, { id: 4, name: "Evercore", slug: "evercore", type: "bank" }],
]);
const org = (field: string, key: string, v: number): MoveCell => ({ field, dim: "org", key, n: v, nVerified: v });
const role = (field: string, key: string, v: number): MoveCell => ({ field, dim: "role", key, n: v, nVerified: v });
const PE = "field:pe";

describe("fieldBreakdown", () => {
  it("says nothing below five verified people", () => {
    expect(fieldBreakdown([org(PE, "1", 4), role(PE, "private equity associate|pe|*|*", 4)], orgs).status).toBe("suppressed");
  });

  it("lists a field's named employers and roles, with the rest as 'other'", () => {
    const b = fieldBreakdown(
      [org(PE, "1", 6), org(PE, "2", 5), org(PE, "rest|pe", 7), role(PE, "private equity associate|pe|*|*", 12), role(PE, "growth equity associate|pe|*|*", 6)],
      orgs,
    );
    expect(b.status).toBe("ok");
    if (b.status !== "ok") return;
    const [row] = b.rows;
    expect(row.label).toBe("Private equity and growth equity");
    expect(row.employers.map((e) => e.name)).toEqual(["KKR", "Blackstone"]);
    expect(row.otherEmployers).toEqual({ label: "Other private equity firms", band: "5-9" });
    expect(row.roles.map((r) => r.label)).toEqual(["Private Equity Associate", "Growth Equity Associate"]);
    expect(row.otherRoles).toBeNull();
  });

  it("shows 'other' only at five or more, and labels nothing under five", () => {
    const b = fieldBreakdown([org(PE, "1", 6), org(PE, "2", 3), org(PE, "rest|pe", 1), role(PE, "x", 7), role(PE, "y", 3)], orgs);
    if (b.status !== "ok") throw new Error("expected ok");
    expect(b.rows[0].employers.map((e) => e.name)).toEqual(["KKR"]); // Blackstone (3) is never named
    expect(b.rows[0].otherEmployers).toBeNull(); // 4 left over: not shown
    expect(b.rows[0].roles.map((r) => r.key)).toEqual(["x"]);
    expect(b.rows[0].otherRoles).toBeNull();
    expect(pickShown([{ key: "a", v: 5, w: 5 }, { key: "b", v: 4, w: 4 }], 9)).toEqual({ shown: [{ key: "a", v: 5, w: 5 }], restV: 4 });
  });

  it("never names an employer it wasn't given (under 15 people or a placeholder)", () => {
    const b = fieldBreakdown([org(PE, "99", 8), role(PE, "x|pe|*|*", 8)], orgs);
    if (b.status !== "ok") throw new Error("expected ok");
    expect(b.rows[0].employers).toEqual([]);
    expect(employerKey({ id: 7, type: "bank", slug: "bank-unlisted" }, 40)).toBe("rest|bank");
    expect(employerKey({ id: 8, type: "school", slug: "mba-program" }, 40)).toBe("rest|school");
    expect(employerKey({ id: 9, type: "bank", slug: "evercore" }, 14)).toBe("rest|bank");
    expect(employerKey({ id: 9, type: "bank", slug: "evercore" }, 15)).toBe("9");
    expect(isPlaceholderOrg("company-unlisted")).toBe(true);
  });

  it("counts fields too small to list inside their sector", () => {
    const cells = [
      org(PE, "1", 10), role(PE, "x|pe|*|*", 10),
      org("field:hf", "rest|hf", 3), role("field:hf", "hedge fund analyst|hf|*|*", 3),
      org("field:vc", "rest|vc", 3), role("field:vc", "venture capital analyst|vc|*|*", 3),
      org("field:tech", "3", 7), role("field:tech", "software engineer|tech|*|*", 7),
    ];
    const b = fieldBreakdown(cells, orgs);
    if (b.status !== "ok") throw new Error("expected ok");
    expect(b.rows.map((r) => r.label)).toEqual(["Private equity and growth equity", "Software and AI engineering", "Other finance"]);
    expect(b.other).toBeNull();
  });

  it("shows 'everything else' only when it reaches five", () => {
    const small = fieldBreakdown([org(PE, "1", 10), role(PE, "x", 10), org("field:law", "rest|law", 2), role("field:law", "z", 2)], orgs);
    const big = fieldBreakdown([org(PE, "1", 10), role(PE, "x", 10), org("field:law", "rest|law", 3), role("field:law", "z", 3), org("field:teaching", "rest|nonprofit", 3), role("field:teaching", "teacher", 3)], orgs);
    if (small.status !== "ok" || big.status !== "ok") throw new Error("expected ok");
    expect(small.other).toBeNull();
    expect(big.rows.map((r) => r.key)).toEqual([PE]);
    expect(big.other?.band).toBe("5-9"); // law (3) and teaching (3) are in different sectors, so they land here
  });

  it("marks moves to another job at the same firm", () => {
    const b = fieldBreakdown([org("field:ib", "4", 9), role("field:ib", "investment banking associate|bank|*|*", 9)], orgs, { stayedOrgId: 4 });
    if (b.status !== "ok") throw new Error("expected ok");
    expect(b.rows[0].employers[0]).toMatchObject({ name: "Evercore", stayed: true });
  });
});

describe("moveField", () => {
  it("uses the title's field, then the kind of employer for generic titles", () => {
    expect(moveField("private equity associate", "pe")).toMatchObject({ key: "field:pe", sector: "finance" });
    expect(moveField("analyst", "bank")).toMatchObject({ key: "type:bank", label: "Banks", sector: "finance" });
    expect(moveField("other", "other")).toMatchObject({ key: "other" });
  });
});

// ---------- Moves from the cohort snapshot: how each field went, the goal, drilling in (D-076) ----------
import { detailOf, drillInto, exploreMoves, followOn, moveOf } from "../../lib/breakdown";
import type { FactPosition, Person } from "../../lib/cohort";
import { filterPeople, movesAfterNoOffer, movesAfterOrg } from "../../lib/explore";

const job = (family: string, orgType: string, orgId: number, start: number, extra: Partial<FactPosition> = {}): FactPosition => ({
  family, orgType, orgId, groupId: null, start, end: null, seniority: 1, comp: null, hours: null, sat: null, cityId: null, ...extra,
});
const person = (positions: FactPosition[], extra: Partial<Person> = {}): Person => ({
  schoolId: 1, schoolTier: 1, gradYear: 2018, degreeLevel: "bachelors", majorCip2: "52", gpaBand: "3.7-3.9", interests: [], verified: true,
  provenance: "self_reported", referral: null, clubIds: [], w: 1,
  facts: { positions, attempts: [], offers: [], intents: [], checkins: [], apps: [], conversations: 0 },
  ...extra,
});
const cohort = {
  orgs: new Map([[4, { name: "Evercore", slug: "evercore", type: "bank" }], [2, { name: "Blackstone", slug: "blackstone", type: "pe" }]]),
  orgPeople: new Map([[4, 40], [2, 20]]),
};

describe("how each field went", () => {
  const people = Array.from({ length: 6 }, (_, k) =>
    person([
      job("investment banking analyst", "bank", 4, 2018),
      job("private equity associate", "pe", 2, 2020, { sat: 4, comp: "200-300k", hours: "55-70" }),
      job(k < 5 ? "mba student" : "corporate development associate", k < 5 ? "school" : "corp", k < 5 ? 9 : 10, 2023),
    ]),
  );

  it("gives years there, satisfaction, pay, hours and the next field, each from five or more people", () => {
    const moves = movesAfterOrg(people, 4);
    const d = detailOf(moves);
    expect(d).toMatchObject({ years: 3, satisfaction: 4, pay: "200-300k", hours: "55-70" });
    expect(d.next).toEqual([{ key: "field:grad", label: "Graduate school", band: "5-9" }]); // corp dev (1) isn't listed
    expect(detailOf(moves.slice(0, 4)).satisfaction).toBeNull(); // four answers: not shown
  });

  it("opens a field to show where its people went next", () => {
    const moves = movesAfterOrg(people, 4);
    const b = exploreMoves(cohort, moves, { stayedOrgId: 4 });
    const drill = drillInto(cohort, moves, b, "field:pe");
    expect(drill?.row.employers.map((e) => e.name)).toEqual(["Blackstone"]);
    expect(drill?.after.status).toBe("ok");
    if (drill?.after.status === "ok") expect(drill.after.rows.map((r) => r.label)).toEqual(["Graduate school"]);
    expect(followOn(moves)).toHaveLength(6);
    expect(moveOf(people[0], 9)).toBeNull();
  });

  it("measures how many later reached the goal, and how long it took", () => {
    const missed = Array.from({ length: 8 }, (_, k) => {
      const p = person([
        job("transaction advisory associate", "accounting", 7, 2020),
        ...(k < 3 ? [job("investment banking associate", "bank", 4, 2022)] : []),
      ]);
      p.facts.attempts = [{ trackId: 1, cycle: 2019, stage: "final_round", outcome: "no_offer", next: 0 }];
      return p;
    });
    const moves = movesAfterNoOffer(missed, 1);
    const d = detailOf(moves, "investment banking associate");
    expect(d.goal?.pct).toBeGreaterThan(25);
    expect(d.goal?.pct).toBeLessThan(50);
    expect(d.goal?.years).toBeNull(); // three got in: too few for a median
    expect(detailOf(moves.slice(0, 4), "investment banking associate").goal).toBeNull(); // under five people
  });

  it("filters to people like the reader", () => {
    const mixed = [...people, person([job("software engineer", "tech", 3, 2018)], { majorCip2: "11", gpaBand: "3.3-3.5" })];
    expect(filterPeople(mixed, { tier: null, major: "11", gpa: null, aim: null })).toHaveLength(1);
    expect(filterPeople(mixed, { tier: 1, major: "52", gpa: "3.7-3.9", aim: null })).toHaveLength(6);
    expect(filterPeople(mixed, { tier: null, major: null, gpa: null, aim: null })).toHaveLength(7);
    mixed[0].facts.intents = [{ trackId: 3, kind: "original", year: 2016 }];
    expect(filterPeople(mixed, { tier: null, major: null, gpa: null, aim: 3 })).toHaveLength(1); // aimed for goal 3
  });
});
