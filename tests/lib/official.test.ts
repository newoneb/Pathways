// Parsers for the official reference lists (SEC, FDIC, IPEDS) and the zip reader, on small fixtures
// shaped like the real files (the real downloads only happen on the Netlify build).
import { describe, expect, it } from "vitest";
import {
  decodeText,
  parseFdic,
  parseIpedsAdmissions,
  parseIpedsDirectory,
  parseSecSubmissions,
  parseSecTickers,
  recentQuarters,
  sicToNaics2,
  sicToType,
  tierFromAdmissionRate,
  unzipEntry,
} from "../../lib/official";
import { bankKeys, domainOf, orgKey, tidyName, uniqueSlug } from "../../lib/refdata";
import { makeZip } from "../helpers/zip";

describe("zip and text decoding", () => {
  it("reads stored and deflated entries by name", () => {
    const zip = makeZip([
      { name: "readme.htm", data: Buffer.from("<p>hi</p>") },
      { name: "sub.txt", data: Buffer.from("adsh\tcik\n".repeat(200)), deflate: true },
    ]);
    expect(unzipEntry(zip, (n) => n.endsWith("sub.txt"))!.toString()).toBe("adsh\tcik\n".repeat(200));
    expect(unzipEntry(zip, (n) => n === "readme.htm")!.toString()).toBe("<p>hi</p>");
    expect(unzipEntry(zip, (n) => n === "missing.csv")).toBeNull();
    expect(() => unzipEntry(Buffer.from("not a zip at all, definitely not"), () => true)).toThrow(/not a zip/);
  });

  it("falls back to Windows-1252 and strips a BOM", () => {
    expect(decodeText(Buffer.from([0x43, 0x61, 0x66, 0xe9]))).toBe("Café"); // é in Windows-1252
    expect(decodeText(Buffer.from("﻿UNITID,INSTNM", "utf8"))).toBe("UNITID,INSTNM");
  });
});

describe("SEC", () => {
  it("keeps the first ticker per company and accepts either column order", () => {
    const json = { data: [[320193, "Apple Inc.", "AAPL", "Nasdaq"], [1652044, "Alphabet Inc.", "GOOGL", "Nasdaq"], [1652044, "Alphabet Inc.", "GOOG", "Nasdaq"], [999, "Tiny Corp", "TINY", "OTC"]] };
    const rows = parseSecTickers(json);
    expect(rows).toHaveLength(3);
    expect(rows.find((r) => r.cik === 1652044)?.ticker).toBe("GOOGL");
    const withFields = parseSecTickers({ fields: ["name", "cik", "exchange", "ticker"], data: [["Apple Inc.", 320193, "Nasdaq", "AAPL"]] });
    expect(withFields[0]).toEqual({ cik: 320193, name: "Apple Inc.", ticker: "AAPL", exchange: "Nasdaq" });
  });

  it("reads SIC and address from sub.txt", () => {
    const text = "adsh\tcik\tname\tsic\tcountryba\tstprba\tcityba\n0000320193-26-000001\t320193\tAPPLE INC\t3571\tUS\tCA\tCUPERTINO\n0000000001-26-000001\t1\tX\t\tUS\t\t\n";
    const subs = parseSecSubmissions(text);
    expect(subs.get(320193)).toEqual({ sic: 3571, state: "CA", city: "CUPERTINO", country: "US" });
    expect(subs.get(1)?.sic).toBeNull();
  });

  it("maps SIC codes to org types and NAICS sectors", () => {
    expect(sicToType(6022)).toBe("bank");
    expect(sicToType(6211)).toBe("bank");
    expect(sicToType(6282)).toBe("asset_mgmt");
    expect(sicToType(6798)).toBe("real_estate"); // REITs
    expect(sicToType(6311)).toBe("insurance");
    expect(sicToType(2834)).toBe("pharma");
    expect(sicToType(8062)).toBe("health"); // hospitals
    expect(sicToType(8111)).toBe("law");
    expect(sicToType(1311)).toBe("energy");
    expect(sicToType(7812)).toBe("media");
    expect(sicToType(8742)).toBe("consulting");
    expect(sicToType(6770)).toBe("exclude"); // blank-check companies
    expect(sicToType(6726)).toBe("exclude"); // funds
    expect(sicToType(7372)).toBe("tech");
    expect(sicToType(2000)).toBe("corp");
    expect(sicToType(null)).toBe("corp");
    expect(sicToNaics2(7372)).toBe("51");
    expect(sicToNaics2(2834)).toBe("31-33");
    expect(sicToNaics2(5812)).toBe("72");
    expect(sicToNaics2(5311)).toBe("44-45");
    expect(sicToNaics2(6798)).toBe("53");
    expect(sicToNaics2(8062)).toBe("62");
    expect(sicToNaics2(4512)).toBe("48-49");
    expect(sicToNaics2(9999)).toBeNull();
  });

  it("lists the quarters whose data sets should exist, newest first", () => {
    expect(recentQuarters(new Date("2026-12-01T00:00:00Z"), 3)).toEqual(["2026q3", "2026q2", "2026q1"]);
    expect(recentQuarters(new Date("2027-01-15T00:00:00Z"), 2)).toEqual(["2026q4", "2026q3"]);
  });
});

describe("FDIC", () => {
  it("unwraps BankFind records", () => {
    const json = { meta: { total: 2 }, data: [{ data: { CERT: 628, NAME: "JPMorgan Chase Bank, National Association", CITY: "Columbus", STALP: "OH", WEBADDR: "www.jpmorganchase.com", ID: "628" }, score: 0 }, { data: { NAME: "" }, score: 0 }] };
    expect(parseFdic(json)).toEqual([{ cert: 628, name: "JPMorgan Chase Bank, National Association", city: "Columbus", state: "OH", website: "www.jpmorganchase.com" }]);
  });
});

describe("IPEDS", () => {
  const hd = [
    "UNITID,INSTNM,IALIAS,CITY,STABBR,WEBADDR,OPEID,ICLEVEL,DEGGRANT,CYACTIVE",
    '144050,University of Chicago,"UChicago, U of C",Chicago,IL,www.uchicago.edu/,00177400,1,1,1',
    "999001,Closed College,,Somewhere,OH,closed.edu,00999900,1,1,2",
    "999002,Beauty Academy,,Town,TX,beauty.example,00999800,3,2,1",
  ].join("\r\n");

  it("keeps active degree-granting schools and pads OPEIDs", () => {
    expect(parseIpedsDirectory(hd)).toEqual([{ unitid: "144050", name: "University of Chicago", city: "Chicago", state: "IL", website: "www.uchicago.edu/", opeid: "00177400" }]);
  });

  it("computes admission rates and selectivity tiers", () => {
    const rates = parseIpedsAdmissions("UNITID,APPLCN,ADMSSN\n144050,37522,2028\n100000,0,0\n");
    expect(rates.get("144050")).toBeCloseTo(0.054, 3);
    expect(rates.has("100000")).toBe(false);
    expect(tierFromAdmissionRate(0.054)).toBe(1);
    expect(tierFromAdmissionRate(0.2)).toBe(2);
    expect(tierFromAdmissionRate(0.4)).toBe(3);
    expect(tierFromAdmissionRate(0.8)).toBe(4);
    expect(tierFromAdmissionRate(null)).toBe(4);
  });
});

describe("matching helpers", () => {
  it("matches names across lists without case, accents, punctuation or legal suffixes", () => {
    expect(orgKey("Apple Inc.")).toBe(orgKey("APPLE INC"));
    expect(orgKey("Moelis & Company")).toBe("moelis");
    expect(orgKey("Nestlé S.A.")).toBe("nestle");
    expect(orgKey("The Goldman Sachs Group, Inc.")).toBe("goldman sachs");
    expect(bankKeys("Wells Fargo Bank, National Association")).toContain("wells fargo");
    expect(bankKeys("Goldman Sachs Bank USA")).toContain("goldman sachs");
    expect(bankKeys("State Street Bank and Trust Company")).toContain("state street");
  });

  it("normalizes domains and tidies all-caps names", () => {
    expect(domainOf("https://www.uchicago.edu/")).toBe("uchicago.edu");
    expect(domainOf("www2.example.org/path")).toBe("example.org");
    expect(domainOf("")).toBeNull();
    expect(tidyName("JPMORGAN CHASE & CO")).toBe("Jpmorgan Chase & Co");
    expect(tidyName("BANK OF AMERICA CORP /DE/")).toBe("Bank of America Corp /De/");
    expect(tidyName("Apple Inc.")).toBe("Apple Inc.");
    expect(tidyName("IBM")).toBe("IBM");
  });

  it("makes unique slugs", () => {
    const used = new Set(["first-state-bank"]);
    expect(uniqueSlug("First State Bank", used, "First State Bank OK")).toBe("first-state-bank-ok");
    expect(uniqueSlug("First State Bank", used)).toBe("first-state-bank-2");
  });
});
