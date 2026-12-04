// Reference data end to end on a real Postgres engine: curated firms and world universities seed
// idempotently; the official SEC, FDIC and IPEDS imports merge into curated rows instead of
// duplicating them; search ranks curated firms first and labels international schools.
import { eq, sql } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import * as t from "../../db/schema";
import type { Db } from "../../lib/db";
import { rowsOf } from "../../lib/db";
import { normalizeName } from "../../lib/normalize";
import { type Fetcher, importFdic, importIpeds, importSec } from "../../lib/official";
import { seedCuratedFirms, seedWorldUniversities } from "../../lib/refdata";
import { search } from "../../lib/search";
import { seedDevSchools, seedTaxonomy } from "../../lib/seed";
import { freshDb } from "../helpers/db";
import { makeZip } from "../helpers/zip";

const NOW = new Date("2026-12-01T12:00:00Z");
let db: Db;

const json = (v: unknown) => new Response(JSON.stringify(v), { status: 200, headers: { "content-type": "application/json" } });
const bytes = (b: Buffer) => new Response(new Uint8Array(b), { status: 200 });
const notFound = () => new Response("not found", { status: 404 });

const fetcher: Fetcher = async (url) => {
  if (url.endsWith("company_tickers_exchange.json"))
    return json({
      fields: ["cik", "name", "ticker", "exchange"],
      data: [
        [320193, "Apple Inc.", "AAPL", "Nasdaq"],
        [19617, "JPMORGAN CHASE & CO", "JPM", "NYSE"],
        [1000001, "Northwind Analytics Inc.", "NWND", "NYSE"],
        [1000002, "Blank Check Acquisition Corp", "BLNK", "Nasdaq"],
        [1000003, "Pink Sheet Co", "PINK", "OTC"],
        [1000004, "Contoso Holdings", "CTSO", "NYSE"],
        [1000005, "Contoso Holdings", "CTS2", "Nasdaq"],
      ],
    });
  if (url.includes("financial-statement-data-sets/2026q3.zip")) {
    const sub = ["adsh\tcik\tname\tsic\tcountryba\tstprba\tcityba", "a\t320193\tAPPLE INC\t3571\tUS\tCA\tCUPERTINO", "b\t1000001\tNORTHWIND\t7372\tUS\tWA\tSEATTLE", "c\t1000002\tBLANK\t6770\tUS\tNY\tNEW YORK", "d\t19617\tJPM\t6021\tUS\tNY\tNEW YORK"].join("\n");
    return bytes(makeZip([{ name: "num.txt", data: Buffer.from("x") }, { name: "sub.txt", data: Buffer.from(sub), deflate: true }]));
  }
  if (url.includes("financial-statement-data-sets/")) return notFound();
  if (url.includes("api.fdic.gov"))
    return json({
      data: [
        { data: { CERT: 628, NAME: "JPMorgan Chase Bank, National Association", CITY: "Columbus", STALP: "OH", WEBADDR: "www.jpmorganchase.com" } },
        { data: { CERT: 1, NAME: "First State Bank", CITY: "Ada", STALP: "OK", WEBADDR: "" } },
        { data: { CERT: 2, NAME: "First State Bank", CITY: "Ozark", STALP: "AL", WEBADDR: "" } },
        { data: { CERT: 3, NAME: "Prairie Valley Bank", CITY: "Ames", STALP: "IA", WEBADDR: "prairievalley.example" } },
      ],
    });
  if (url.includes("ipeds/datacenter/data/HD2025.zip")) {
    const hd = [
      "UNITID,INSTNM,CITY,STABBR,WEBADDR,OPEID,DEGGRANT,CYACTIVE",
      "144050,University of Chicago,Chicago,IL,www.uchicago.edu/,00177400,1,1",
      "999100,Lakeview Community College,Lakeview,MI,lakeview.example,00999100,1,1",
    ].join("\n");
    return bytes(makeZip([{ name: "hd2025.csv", data: Buffer.from(hd), deflate: true }]));
  }
  if (url.includes("ipeds/datacenter/data/ADM2025.zip")) return bytes(makeZip([{ name: "adm2025.csv", data: Buffer.from("UNITID,APPLCN,ADMSSN\n144050,37522,2028\n") }]));
  return notFound();
};

beforeAll(async () => {
  db = (await freshDb()).db as unknown as Db;
  await seedTaxonomy(db);
  await seedDevSchools(db);
}, 60_000);

describe("bundled reference data", () => {
  it("seeds the curated firms and 10,000+ world universities, then skips unchanged data", async () => {
    const firms = await seedCuratedFirms(db);
    expect(firms.inserted).toBeGreaterThan(900);
    const unis = await seedWorldUniversities(db);
    expect(unis.inserted + unis.updated).toBeGreaterThan(10_000);
    const [{ n }] = rowsOf<{ n: number }>(await db.execute(sql`select count(*)::int as n from schools`));
    expect(n).toBeGreaterThan(10_000);
    // The dev school and the world list's entry for the same university are one row.
    const chicago = await db.select().from(t.schools).where(sql`lower(${t.schools.name}) = 'university of chicago'`);
    expect(chicago).toHaveLength(1);
    expect(chicago[0].domains).toContain("uchicago.edu");
    expect(await seedCuratedFirms(db)).toMatchObject({ skipped: true });
    expect(await seedWorldUniversities(db)).toMatchObject({ skipped: true });
  }, 120_000);
});

describe("official imports", () => {
  it("SEC: merges into curated firms, skips SPACs and OTC, disambiguates duplicate names", async () => {
    await importSec(db, fetcher, NOW);
    const [apple] = await db.select().from(t.orgs).where(eq(t.orgs.name, "Apple"));
    expect(apple).toMatchObject({ source: "curated", ticker: "AAPL", externalId: "sec:320193", state: "CA", city: "Cupertino" });
    const [jpm] = await db.select().from(t.orgs).where(eq(t.orgs.name, "JPMorgan"));
    expect(jpm.ticker).toBe("JPM"); // "JPMORGAN CHASE & CO" matched the alias "JPMorgan Chase"
    const [northwind] = await db.select().from(t.orgs).where(eq(t.orgs.externalId, "sec:1000001"));
    expect(northwind).toMatchObject({ name: "Northwind Analytics Inc.", type: "tech", naics2: "51", source: "sec" });
    expect(await db.select().from(t.orgs).where(eq(t.orgs.externalId, "sec:1000002"))).toHaveLength(0); // blank check
    expect(await db.select().from(t.orgs).where(eq(t.orgs.externalId, "sec:1000003"))).toHaveLength(0); // OTC
    const contoso = await db.select({ name: t.orgs.name }).from(t.orgs).where(sql`${t.orgs.name} like 'Contoso Holdings%'`);
    expect(contoso.map((c) => c.name).sort()).toEqual(["Contoso Holdings (CTS2)", "Contoso Holdings (CTSO)"]);
  });

  it("FDIC: big banks attach to curated firms; same-name community banks get their town", async () => {
    await importFdic(db, fetcher);
    expect(await db.select().from(t.orgs).where(eq(t.orgs.externalId, "fdic:628"))).toHaveLength(0); // JPMorgan already holds sec:19617
    const firstState = await db.select({ name: t.orgs.name, type: t.orgs.type }).from(t.orgs).where(sql`${t.orgs.name} like 'First State Bank%'`);
    expect(firstState.map((b) => b.name).sort()).toEqual(["First State Bank (Ada, OK)", "First State Bank (Ozark, AL)"]);
    expect(firstState.every((b) => b.type === "bank")).toBe(true);
    const [prairie] = await db.select().from(t.orgs).where(eq(t.orgs.externalId, "fdic:3"));
    expect(prairie).toMatchObject({ name: "Prairie Valley Bank", state: "IA", source: "fdic" });
    // Re-running is a no-op for unchanged rows.
    const before = rowsOf<{ n: number }>(await db.execute(sql`select count(*)::int as n from orgs`))[0].n;
    await importFdic(db, fetcher);
    expect(rowsOf<{ n: number }>(await db.execute(sql`select count(*)::int as n from orgs`))[0].n).toBe(before);
  });

  it("IPEDS: enriches the existing school row and adds new colleges with a tier", async () => {
    await importIpeds(db, fetcher, NOW);
    const chicago = await db.select().from(t.schools).where(sql`lower(${t.schools.name}) = 'university of chicago'`);
    expect(chicago).toHaveLength(1);
    expect(chicago[0]).toMatchObject({ unitid: "144050", opeid: "00177400", state: "IL", city: "Chicago", tierCluster: 1, source: "ipeds" });
    const [lakeview] = await db.select().from(t.schools).where(eq(t.schools.unitid, "999100"));
    expect(lakeview).toMatchObject({ name: "Lakeview Community College", state: "MI", tierCluster: 4, country: "US" });
  });
});

describe("search and name matching with 10k+ entries", () => {
  it("ranks curated firms above list entries and labels countries", async () => {
    const hits = await search(db, "Apple", ["org"]);
    expect(hits[0]).toMatchObject({ label: "Apple" });
    const goldman = await search(db, "Goldman", ["org"]);
    expect(goldman[0].label).toBe("Goldman Sachs");
    const schools = await search(db, "Ludwig-Maximilians", ["school"]);
    expect(schools[0].sub).toBe("Germany");
    const us = await search(db, "University of Chicago", ["school"]);
    expect(us[0]).toMatchObject({ label: "University of Chicago", sub: "IL" });
  });

  it("matches a typed employer to the curated firm, not a look-alike", async () => {
    expect((await normalizeName(db, "org", "Apple Inc")).id).toBe((await db.select().from(t.orgs).where(eq(t.orgs.name, "Apple")))[0].id);
    const r = await normalizeName(db, "org", "Blackstone");
    expect(r.source).toBe("exact");
  });
});
