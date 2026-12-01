// F5 acceptance: deterministic, always an interval, suppressed when n_eff < 5 (spec §17.1-17.2).
import { describe, expect, it } from "vitest";
import { MATCH_WEIGHTS, jaccard, peopleLikeYou, similarity, type Candidate, type MatchQuery } from "../../lib/match";

const q: MatchQuery = { schoolTier: 1, majorCip2: "45", gpaBand: "3.7-3.89", interests: ["deals", "markets"], gradYear: 2027 };
const cand = (id: number, over: Partial<Candidate> = {}): Candidate => ({
  profileId: id, schoolTier: 1, majorCip2: "45", gpaBand: "3.7-3.89", interests: ["deals"], gradYear: 2026, weight: 1,
  outcome: id % 3 === 0 ? "no_offer" : "offer_accepted", destination: id % 2 ? "pe associate|pe|*|*" : "ib analyst|bank|*|*", ...over,
});
const priors = { outcomes: { offer_accepted: 0.5, no_offer: 0.5 }, destinations: { "pe associate|pe|*|*": 0.5, "ib analyst|bank|*|*": 0.5 } };

describe("similarity (§17.1)", () => {
  it("applies the weighted formula", () => {
    const p = cand(1, { schoolTier: 2, gpaBand: "3.0-3.39", interests: ["markets", "strategy", "data"], gradYear: 2031 });
    const expected = 0 + MATCH_WEIGHTS.major + MATCH_WEIGHTS.gpa * (1 - 2 / 4) + MATCH_WEIGHTS.interests * (1 / 4) + MATCH_WEIGHTS.year * Math.exp(-1);
    expect(similarity(q, p)).toBeCloseTo(expected, 12);
  });
  it("scores an identical profile at 1", () => {
    expect(similarity(q, cand(1, { interests: ["deals", "markets"], gradYear: 2027 }))).toBeCloseTo(1, 12);
  });
  it("defines Jaccard of two empty sets as 0", () => {
    expect(jaccard([], [])).toBe(0);
  });
});

describe("peopleLikeYou", () => {
  const many = Array.from({ length: 40 }, (_, i) => cand(i + 1, { gradYear: 2020 + (i % 7), gpaBand: i % 2 ? "3.4-3.69" : "3.7-3.89" }));

  it("is deterministic, including under reordering", () => {
    const a = peopleLikeYou(q, many, priors);
    const b = peopleLikeYou(q, [...many].reverse(), priors);
    expect(a).toEqual(b);
    expect(a).toEqual(peopleLikeYou(q, many, priors));
  });

  it("always shows an interval around each estimate", () => {
    const r = peopleLikeYou(q, many, priors);
    expect(r.status).toBe("ok");
    if (r.status !== "ok") return;
    for (const e of [...r.outcomes, ...r.destinations]) {
      expect(e.lo).toBeLessThanOrEqual(e.pct);
      expect(e.hi).toBeGreaterThanOrEqual(e.pct);
      expect(e.hi).toBeGreaterThan(e.lo);
    }
  });

  it("suppresses when the effective sample size is below 5", () => {
    expect(peopleLikeYou(q, many.slice(0, 4), priors).status).toBe("suppressed");
  });

  it("doesn't let unverified submissions alone unlock a result (C3)", () => {
    const unverified = many.map((c) => ({ ...c, weight: 0.25 }));
    expect(peopleLikeYou(q, unverified, priors).status).toBe("suppressed");
  });
});
