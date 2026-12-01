// Contract for T102: complementary suppression (spec §14 rules 1-2, ARCHITECTURE.md §5).
// Workers must not edit this file.
import { describe, expect, it } from "vitest";
import { complementarySuppress } from "../../lib/privacy";

describe("complementarySuppress", () => {
  it("hides nothing when every cell has n >= 5", () => {
    expect(complementarySuppress({ a: 10, b: 20, c: 30 }, [["a", "b", "c"]])).toEqual([]);
  });

  it("treats exactly k as visible", () => {
    expect(complementarySuppress({ a: 5, b: 5 }, [["a", "b"]])).toEqual([]);
  });

  it("hides the next-smallest cell when one small cell could be backed out of a total", () => {
    expect(complementarySuppress({ a: 3, b: 12, c: 8, d: 40 }, [["a", "b", "c", "d"]])).toEqual(["a", "c"]);
  });

  it("needs no extra cell when two cells are already hidden", () => {
    expect(complementarySuppress({ a: 3, b: 4, c: 20 }, [["a", "b", "c"]])).toEqual(["a", "b"]);
  });

  it("breaks ties by key", () => {
    expect(complementarySuppress({ a: 2, b: 9, c: 9 }, [["a", "b", "c"]])).toEqual(["a", "b"]);
  });

  it("repeats across rows and columns until nothing changes", () => {
    // 2 x 3 table: rows and columns are each published totals.
    const cells = { x1: 2, x2: 7, x3: 30, y1: 6, y2: 25, y3: 40 };
    const groups = [
      ["x1", "x2", "x3"], // row x
      ["y1", "y2", "y3"], // row y
      ["x1", "y1"], // column 1
      ["x2", "y2"], // column 2
      ["x3", "y3"], // column 3
    ];
    expect(complementarySuppress(cells, groups)).toEqual(["x1", "x2", "y1", "y2"]);
  });

  it("leaves a group alone when no visible cell is left to hide", () => {
    expect(complementarySuppress({ a: 1, b: 2 }, [["a", "b"]])).toEqual(["a", "b"]);
    expect(complementarySuppress({ a: 3 }, [["a"]])).toEqual(["a"]);
  });

  it("still hides small cells that belong to no group", () => {
    expect(complementarySuppress({ a: 2, b: 50 }, [])).toEqual(["a"]);
  });
});
