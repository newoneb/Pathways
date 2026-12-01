// Contract for T101 (spec §14, ARCHITECTURE.md §5, C2, C3). Workers must not edit this file.
import { describe, expect, it } from "vitest";
import {
  K_MIN,
  SMALL_ORG_MIN,
  SUPPRESSED_MESSAGE,
  bandCount,
  displayOrg,
  distinctVerifiedCount,
  effectiveSampleSize,
  publicCell,
  sharePct,
} from "../../lib/privacy";

describe("constants", () => {
  it("k is 5 and the small-org floor is 15", () => {
    expect(K_MIN).toBe(5);
    expect(SMALL_ORG_MIN).toBe(15);
  });
  it("uses the spec's suppression message", () => {
    expect(SUPPRESSED_MESSAGE).toBe("Not enough data yet — add your path to help unlock this.");
  });
});

describe("distinctVerifiedCount (C3: count people, not rows)", () => {
  it("counts a profile once however many rows it has", () => {
    const rows = [
      { profileId: 1, verified: true },
      { profileId: 1, verified: true },
      { profileId: 2, verified: true },
    ];
    expect(distinctVerifiedCount(rows)).toBe(2);
  });
  it("ignores unverified profiles", () => {
    expect(distinctVerifiedCount([{ profileId: 1, verified: false }, { profileId: 2, verified: true }])).toBe(1);
  });
  it("is 0 for no rows", () => {
    expect(distinctVerifiedCount([])).toBe(0);
  });
});

describe("effectiveSampleSize", () => {
  it("equals n for equal weights", () => {
    expect(effectiveSampleSize([1, 1, 1, 1, 1])).toBe(5);
    expect(effectiveSampleSize([10])).toBe(1);
  });
  it("discounts unequal weights", () => {
    expect(effectiveSampleSize([1, 0.25])).toBeCloseTo(1.5625 / 1.0625, 10);
  });
  it("is 0 for no weight", () => {
    expect(effectiveSampleSize([])).toBe(0);
    expect(effectiveSampleSize([0, 0])).toBe(0);
  });
});

describe("bandCount (C2)", () => {
  it("bands counts", () => {
    expect([5, 9, 10, 19, 20, 49, 50, 1000].map(bandCount)).toEqual([
      "5-9", "5-9", "10-19", "10-19", "20-49", "20-49", "50+", "50+",
    ]);
  });
  it("refuses to band a count below k", () => {
    expect(() => bandCount(4)).toThrow();
  });
});

describe("sharePct (C2)", () => {
  it("rounds to the nearest 5 percent", () => {
    expect([0, 0.12, 0.13, 0.333, 0.976, 1].map(sharePct)).toEqual([0, 10, 15, 35, 100, 100]);
  });
  it("clamps to 0..100", () => {
    expect(sharePct(-0.2)).toBe(0);
    expect(sharePct(1.4)).toBe(100);
  });
});

describe("displayOrg (rule 5)", () => {
  it("shows the org at 15+ distinct profiles", () => {
    expect(displayOrg(7, "bank", 15)).toEqual({ kind: "org", orgId: 7 });
  });
  it("rolls up to the org type below 15", () => {
    expect(displayOrg(7, "bank", 14)).toEqual({ kind: "type", orgType: "bank" });
  });
});

describe("publicCell (rules 1 + C2)", () => {
  it("suppresses below k", () => {
    expect(publicCell(4, 0.5)).toEqual({ status: "suppressed", message: SUPPRESSED_MESSAGE });
  });
  it("shows a band and a rounded share at k and above", () => {
    expect(publicCell(5, 0.2)).toEqual({ status: "ok", band: "5-9", pct: 20 });
    expect(publicCell(12, 0.333)).toEqual({ status: "ok", band: "10-19", pct: 35 });
  });
});

describe("hardening (CTO review)", () => {
  it("never displays a non-finite count", () => {
    expect(publicCell(Number.NaN, 0.5)).toEqual({ status: "suppressed", message: SUPPRESSED_MESSAGE });
    expect(() => bandCount(Number.NaN)).toThrow();
  });
});
