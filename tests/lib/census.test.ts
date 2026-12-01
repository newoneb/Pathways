// Census parsing (spec §15). No network: fixtures mirror the API's [header, ...rows] shape.
import { describe, expect, it } from "vitest";
import { censusInt, censusRowsToObjects, j2jRow, parseCsvLine, pseoEarningRows, pseoFlowRows } from "../../lib/census";

describe("Census PSEO", () => {
  const api = [
    ["INSTITUTION", "DEGREE_LEVEL", "CIPCODE", "GRAD_COHORT", "NAICS", "Y1_GRADS_EMP", "Y5_GRADS_EMP", "Y10_GRADS_EMP", "us"],
    ["00377500", "05", "45", "2011", "52", "120", "95", null, "1"],
    ["00377500", "05", "45", "2011", "00", "900", "800", "700", "1"],
    ["00377500", "05", "45", "2011", "54", "-1", "30", "25", "1"],
  ];
  it("turns the header row into objects", () => {
    expect(censusRowsToObjects(api)[0].NAICS).toBe("52");
    expect(() => censusRowsToObjects({})).toThrow();
  });
  it("drops all-industry totals and treats suppressed values as missing", () => {
    const rows = pseoFlowRows(censusRowsToObjects(api));
    expect(rows.map((r) => r.naics2)).toEqual(["52", "54"]);
    expect(rows[0]).toMatchObject({ opeid: "00377500", y1GradsEmp: 120, y10GradsEmp: null });
    expect(rows[1].y1GradsEmp).toBeNull();
  });
  it("maps earnings percentiles", () => {
    const rows = pseoEarningRows(censusRowsToObjects([["INSTITUTION", "Y1_P50_EARNINGS", "Y5_P50_EARNINGS"], ["00377500", "71000", "104000"]]));
    expect(rows[0]).toMatchObject({ y1P50: 71000, y5P50: 104000, y1P25: null });
  });
  it("parses integers defensively", () => {
    expect([censusInt("12"), censusInt(""), censusInt(null), censusInt("-9"), censusInt("x")]).toEqual([12, null, null, null, null]);
  });
});

describe("Census J2J", () => {
  const header = ["periodicity", "geography_orig", "industry_orig", "geography", "industry", "year", "quarter", "EE"];
  it("reads origin and destination industries by header name", () => {
    expect(j2jRow(header, ["Q", "00", "52", "00", "54", "2024", "2", "1500"])).toEqual({
      originNaics2: "52", destNaics2: "54", originCbsa: null, destCbsa: null, yearQuarter: "2024Q2", flows: 1500,
    });
    expect(j2jRow(header, ["Q", "35620", "52", "16980", "52", "2024", "2", "40"])?.originCbsa).toBe("35620");
  });
  it("skips all-industry totals and suppressed flows", () => {
    expect(j2jRow(header, ["Q", "00", "00", "00", "54", "2024", "2", "10"])).toBeNull();
    expect(j2jRow(header, ["Q", "00", "52", "00", "54", "2024", "2", ""])).toBeNull();
  });
  it("parses quoted CSV fields", () => {
    expect(parseCsvLine('a,"b, c","say ""hi"""')).toEqual(["a", "b, c", 'say "hi"']);
  });
});
