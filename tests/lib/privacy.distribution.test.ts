// Breakdowns shown on public pages (spec §14 rules 1-2, C2, C3, F2 acceptance).
import { describe, expect, it } from "vitest";
import { SUPPRESSED_MESSAGE, cellWeight, publicCount, safeDistribution } from "../../lib/privacy";

const row = (key: string, n: number, nVerified = n) => ({ key, n, nVerified });

describe("safeDistribution", () => {
  it("shows nothing when the whole breakdown has fewer than 5 verified people", () => {
    expect(safeDistribution([row("a", 10, 2), row("b", 3, 2)])).toEqual({ status: "suppressed", message: SUPPRESSED_MESSAGE });
  });

  it("hides small cells plus a complementary cell, merging them into Other when Other reaches k", () => {
    const d = safeDistribution([row("pe", 20), row("corp", 10), row("hf", 3), row("mba", 6)]);
    expect(d.status).toBe("ok");
    if (d.status !== "ok") return;
    // hf (3) is below k; mba (6) is the smallest visible cell, hidden so hf can't be backed out of the total.
    expect(d.items.map((i) => i.key)).toEqual(["pe", "corp"]);
    expect(d.items.map((i) => i.pct)).toEqual([50, 25]);
    expect(d.other).toEqual({ band: "5-9", pct: 25 });
    expect(d.total).toBe("20-49");
  });

  it("drops Other when the hidden cells together stay under k", () => {
    const d = safeDistribution([row("a", 30), row("b", 1), row("c", 2)]);
    expect(d.status === "ok" && d.other).toBeNull();
    expect(d.status === "ok" && d.items.map((i) => i.key)).toEqual(["a"]);
  });

  it("thresholds on verified people only, however many unverified rows a cell has (C3)", () => {
    const d = safeDistribution([row("a", 12, 3), row("b", 20), row("c", 8)]);
    expect(d.status === "ok" && d.items.map((i) => i.key)).toEqual(["b"]);
    expect(d.status === "ok" && d.other?.band).toBe("10-19");
  });

  it("weights unverified submissions at 0.25 in shares (spec F1)", () => {
    expect(cellWeight(20, 10)).toBe(12.5);
    const d = safeDistribution([row("a", 20, 10), row("b", 10, 10)]);
    expect(d.status === "ok" && d.items).toEqual([
      { key: "a", band: "10-19", pct: 55 },
      { key: "b", band: "10-19", pct: 45 },
    ]);
  });

  it("never returns a visible cell below k", () => {
    const sizes = [1, 2, 3, 4, 5, 6, 7, 9, 12, 30];
    for (let mask = 1; mask < 1 << sizes.length; mask += 37) {
      const rows = sizes.filter((_, i) => mask & (1 << i)).map((n, i) => row(`k${i}`, n));
      const d = safeDistribution(rows);
      if (d.status !== "ok") continue;
      for (const item of d.items) expect(rows.find((r) => r.key === item.key)!.nVerified).toBeGreaterThanOrEqual(5);
      const hidden = rows.filter((r) => !d.items.some((i) => i.key === r.key));
      expect(hidden.length === 1).toBe(false); // a single hidden cell could be backed out of the total
    }
  });
});

describe("publicCount", () => {
  it("bands counts of 5+ and suppresses smaller ones", () => {
    expect(publicCount(4)).toEqual({ status: "suppressed", message: SUPPRESSED_MESSAGE });
    expect(publicCount(412)).toEqual({ status: "ok", band: "50+" });
  });
});
