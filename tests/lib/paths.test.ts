// F4 acceptance: a synthetic graph returns the correct top paths in order (§17.4), plus C4.
import { describe, expect, it } from "vitest";
import { backwardSearch, rankReversePaths } from "../../lib/paths";

describe("backwardSearch (§17.4 Markov score)", () => {
  // P(T|A)=1, P(T|B)=1, P(A|C)=8/12, P(B|C)=4/12 (edge n=4 < 5, dropped), P(B|D)=1, P(D|E)=1
  const edges = [
    { from: "A", to: "T", n: 10 },
    { from: "B", to: "T", n: 20 },
    { from: "C", to: "A", n: 8 },
    { from: "C", to: "B", n: 4 },
    { from: "D", to: "B", n: 12 },
    { from: "E", to: "D", n: 6 },
  ];
  it("ranks by Π P(next|current), then total n, dropping weak edges", () => {
    const got = backwardSearch(edges, "T").map((p) => p.nodes.join(">"));
    expect(got).toEqual(["E>D>B>T", "D>B>T", "B>T", "A>T", "C>A>T"]);
  });
  it("caps paths at 4 hops", () => {
    const chain = ["a", "b", "c", "d", "e", "f"].map((x, i, xs) => ({ from: x, to: xs[i + 1] ?? "T", n: 9 }));
    expect(Math.max(...backwardSearch(chain, "T").map((p) => p.nodes.length - 1))).toBe(4);
  });
});

describe("rankReversePaths (C4: observed routes first)", () => {
  const T = "pe associate|pe|*|*";
  const X = "ib analyst|bank|*|*";
  const Y = "consultant|consulting|*|*";
  const Z = "audit|consulting|*|*";
  const W = "engineer|corp|*|*";
  const rows = [
    { path: `${X} > ${T}`, n: 22, nVerified: 20, medianYears: 2 },
    { path: `${Y} > ${T}`, n: 8, nVerified: 8, medianYears: 2 },
    { path: `${Z} > ${X} > ${T}`, n: 5, nVerified: 5, medianYears: 4 },
    { path: `${W} > ${T}`, n: 9, nVerified: 4, medianYears: 3 }, // under k verified: dropped
    { path: `${X} > hf analyst|hf|*|*`, n: 30, nVerified: 30, medianYears: 2 }, // different target
  ];
  const edges = [
    { from: X, to: T, n: 20 },
    { from: Y, to: T, n: 8 },
    { from: Z, to: X, n: 5 },
    { from: X, to: "hf analyst|hf|*|*", n: 30 },
  ];
  it("orders routes by how many verified people took the whole route", () => {
    const { top } = rankReversePaths(rows, edges, "pe associate");
    expect(top.map((r) => r.nodes.length)).toEqual([2, 2, 3]);
    expect(top.map((r) => r.nVerified)).toEqual([20, 8, 5]);
  });
  it("lists observed-but-rare routes as unusual, by lowest Markov probability", () => {
    const { top, unusual } = rankReversePaths(rows, edges, "pe associate", 2);
    expect(top).toHaveLength(2);
    expect(unusual.map((r) => r.nodes[0])).toEqual([Z]);
  });
  it("never invents a route from edges alone", () => {
    const { top } = rankReversePaths([], edges, "pe associate");
    expect(top).toEqual([]);
  });
});
