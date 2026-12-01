// Spec §17.2 (shrinkage, Beta intervals) and §17.3 (entropy, normalization).
import { describe, expect, it } from "vitest";
import { betaCdf, betaQuantile, median, normalize0to100, shannonEntropy, shrinkShares } from "../../lib/scoring";

describe("Beta distribution", () => {
  it("matches the closed form for integer parameters", () => {
    // I_0.5(2,3) = Σ_{j=2..4} C(4,j)/16 = 11/16
    expect(betaCdf(0.5, 2, 3)).toBeCloseTo(0.6875, 10);
    expect(betaCdf(0.3, 5, 5) + betaCdf(0.7, 5, 5)).toBeCloseTo(1, 10);
  });
  it("inverts the CDF", () => {
    expect(betaQuantile(0.6875, 2, 3)).toBeCloseTo(0.5, 9);
    expect(betaQuantile(0.3, 1, 1)).toBeCloseTo(0.3, 9);
    expect(betaQuantile(0, 2, 2)).toBe(0);
    expect(betaQuantile(1, 2, 2)).toBe(1);
  });
});

describe("shrinkShares (§17.2)", () => {
  const out = Object.fromEntries(shrinkShares({ a: 3, b: 1 }, { a: 1, b: 1 }, 10).map((s) => [s.key, s]));
  it("shrinks toward the prior with weight alpha", () => {
    expect(out.a.mean).toBeCloseTo(8 / 14, 12); // (3 + 10·0.5) / (4 + 10)
    expect(out.b.mean).toBeCloseTo(6 / 14, 12);
  });
  it("gives an 80% interval from Beta(α·π + s, α·(1−π) + S − s)", () => {
    expect(out.a.lo).toBeCloseTo(betaQuantile(0.1, 8, 6), 12);
    expect(out.a.hi).toBeCloseTo(betaQuantile(0.9, 8, 6), 12);
    expect(out.a.lo).toBeLessThan(out.a.mean);
    expect(out.a.hi).toBeGreaterThan(out.a.mean);
  });
  it("gives no mass to an outcome with zero prior and zero count", () => {
    const r = shrinkShares({ a: 5 }, { a: 1, b: 0 }, 10).find((s) => s.key === "b")!;
    expect(r).toEqual({ key: "b", mean: 0, lo: 0, hi: 0 });
  });
});

describe("optionality (§17.3)", () => {
  it("uses Shannon entropy in nats", () => {
    expect(shannonEntropy([1, 1, 1, 1])).toBeCloseTo(Math.log(4), 12);
    expect(shannonEntropy([5])).toBe(0);
    expect(shannonEntropy([])).toBe(0);
  });
  it("normalizes to 0-100", () => {
    expect(normalize0to100([0, 0.5, 1])).toEqual([0, 50, 100]);
    expect(normalize0to100([2, 2])).toEqual([50, 50]);
  });
});

describe("median", () => {
  it("handles odd, even and empty inputs", () => {
    expect(median([3, 1, 2])).toBe(2);
    expect(median([1, 2, 3, 4])).toBe(2.5);
    expect(median([])).toBeNull();
  });
});
