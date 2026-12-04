// Named groups for less common destinations (D-062): every row shown still has 5+ verified people,
// but rare destinations are counted inside the nearest broader group instead of one "other" bucket.
import { describe, expect, it } from "vitest";
import { K_MIN, safeDistribution } from "../../lib/privacy";
import { nodeLadder, roleLadder, rollupLabel } from "../../lib/rollup";
import { roleNode } from "../../lib/nodes";

const row = (key: string, n: number, nVerified = n) => ({ key, n, nVerified });
const node = (family: string, type: string) => roleNode(family, type);

describe("rollup ladders", () => {
  it("climbs from a role to its field, then to its sector; generic titles use the employer type", () => {
    expect(roleLadder("hedge fund analyst", "hf")).toEqual(["field:hf", "sector:finance"]);
    expect(roleLadder("MBA student", "school")).toEqual(["field:grad"]);
    expect(roleLadder("vice president", "bank")).toEqual(["type:bank", "sector:finance"]);
    expect(roleLadder("other", "other")).toEqual([]);
    expect(nodeLadder(node("real estate analyst", "pe"))).toEqual(["field:re", "sector:realestate"]);
  });

  it("labels a group plainly, or as 'other' when a more specific row from it is listed", () => {
    expect(rollupLabel("field:pe", false)).toBe("Private equity and growth equity");
    expect(rollupLabel("field:pe", true)).toBe("Private equity and growth equity, other roles");
    expect(rollupLabel("sector:finance", true)).toBe("Other finance");
    expect(rollupLabel("emptype:bank", false)).toBe("Banks");
    expect(rollupLabel("type:bank", true)).toBe("Other roles at banks");
  });
});

describe("safeDistribution with a ladder", () => {
  it("names the 3rd and 4th destinations as groups when each rare role is under 5", () => {
    const rows = [
      row(node("investment banking associate", "bank"), 12),
      row(node("private equity associate", "pe"), 8),
      row(node("hedge fund analyst", "hf"), 3),
      row(node("quantitative trader", "hf"), 2),
      row(node("actuarial analyst", "insurance"), 2),
      row(node("credit analyst", "bank"), 3),
      row(node("real estate analyst", "pe"), 3),
      row(node("software engineer", "corp"), 1),
    ];
    const plain = safeDistribution(rows);
    const laddered = safeDistribution(rows, nodeLadder);
    expect(plain.status === "ok" && plain.items.length).toBe(2);
    expect(laddered.status).toBe("ok");
    if (laddered.status !== "ok") return;
    expect(laddered.items.map((i) => i.key)).toEqual([
      node("investment banking associate", "bank"),
      node("private equity associate", "pe"),
      "field:hf",
      "sector:finance",
    ]);
    // Hedge funds: no hedge-fund row is listed on its own, so it reads plainly. Finance: IB and PE rows are listed, so "Other finance".
    expect(laddered.items[2].rollup).toEqual({ sibling: false });
    expect(laddered.items[3].rollup).toEqual({ sibling: true });
    expect(laddered.items[2].band).toBe("5-9");
    // Real estate (3) and the lone software engineer can't be named anywhere and are under 5 together, so there's no leftover row.
    expect(laddered.other).toBeNull();
  });

  it("never shows a group with fewer than 5 verified people, and thresholds on verified only (C3)", () => {
    const rows = [row("a", 20), row("b1", 4, 1), row("b2", 4, 2), row("c", 3)];
    const d = safeDistribution(rows, (k) => (k.startsWith("b") ? ["field:b"] : []));
    expect(d.status === "ok" && d.items.map((i) => i.key)).toEqual(["a"]);
  });

  it("keeps every row at 5+ verified people on random inputs", () => {
    let seed = 7;
    const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31);
    const families = ["hedge fund analyst", "quantitative trader", "real estate analyst", "credit analyst", "software engineer", "founder", "mba student", "analyst", "management consultant"];
    const types = ["bank", "pe", "hf", "corp", "startup", "school"];
    for (let trial = 0; trial < 300; trial++) {
      const rows = Array.from({ length: 2 + Math.floor(rnd() * 10) }, (_, i) => {
        const n = 1 + Math.floor(rnd() * 9);
        return row(node(families[Math.floor(rnd() * families.length)], types[i % types.length]) + `|${i}`, n, Math.floor(rnd() * (n + 1)));
      });
      const d = safeDistribution(rows, (k) => nodeLadder(k.split("|").slice(0, 4).join("|")));
      if (d.status !== "ok") continue;
      // Recompute each shown row's verified count from the inputs and check the rule directly:
      // a row not listed on its own counts toward the first group on its ladder that is listed.
      const listed = new Set(d.items.map((i) => i.key));
      const ladderOf = (k: string) => nodeLadder(k.split("|").slice(0, 4).join("|"));
      for (const item of d.items) {
        const members = item.rollup
          ? rows.filter((r) => !listed.has(r.key) && ladderOf(r.key).find((g) => listed.has(g)) === item.key)
          : rows.filter((r) => r.key === item.key);
        expect(members.reduce((s, r) => s + r.nVerified, 0)).toBeGreaterThanOrEqual(K_MIN);
      }
      // No exact row under 5 is ever named.
      for (const r of rows) if (r.nVerified < K_MIN) expect(d.items.some((i) => i.key === r.key)).toBe(false);
    }
  });
});
