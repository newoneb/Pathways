// Contract for task T000, written by the CTO. Workers must not edit this file.
import { describe, expect, it } from "vitest";
import { slugify } from "../../lib/slug";

describe("slugify", () => {
  it("lowercases and hyphenates words", () => {
    expect(slugify("Evercore Restructuring")).toBe("evercore-restructuring");
  });

  it("strips accents", () => {
    expect(slugify("Société Générale")).toBe("societe-generale");
  });

  it("turns each run of symbols and spaces into one hyphen", () => {
    expect(slugify("M&A / Capital  Markets")).toBe("m-a-capital-markets");
  });

  it("trims leading and trailing separators", () => {
    expect(slugify("  --Goldman Sachs--  ")).toBe("goldman-sachs");
  });

  it("keeps digits", () => {
    expect(slugify("Big 4 Transaction Advisory")).toBe("big-4-transaction-advisory");
  });

  it("returns an empty string when nothing is left", () => {
    expect(slugify("!!!")).toBe("");
  });
});
