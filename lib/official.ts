// Official U.S. reference lists, merged into orgs and schools:
//   - SEC EDGAR: listed companies (company_tickers_exchange.json) with SIC codes from the latest
//     Financial Statement Data Sets (sub.txt), mapped to an org type and NAICS sector.
//   - FDIC BankFind: every active FDIC-insured bank.
//   - NCES IPEDS: every active degree-granting U.S. institution, with OPEID and a selectivity tier
//     from its admission rate.
// All three are U.S. government works (public domain). They are fetched where the internet is open
// (the Netlify build), at most monthly, and a failure never blocks a deploy (scripts/import-reference.ts).
import { inflateRawSync } from "node:zlib";
import { eq } from "drizzle-orm";
import * as t from "../db/schema";
import { parseCsvLine } from "./census";
import type { Db } from "./db";
import { bankKeys, chunked, domainOf, orgKey, tidyName, uniqueSlug } from "./refdata";
import type { OrgType } from "./taxonomy";

export type Fetcher = (url: string) => Promise<Response>;

/** SEC asks automated clients to name themselves with a contact (fair-access policy). */
export function dataUserAgent(): string {
  const fromEmail = /<([^>]+)>/.exec(process.env.EMAIL_FROM ?? "")?.[1] ?? process.env.EMAIL_FROM;
  let host = "localhost";
  try {
    host = new URL(process.env.SITE_URL ?? process.env.URL ?? "http://localhost").hostname;
  } catch {
    // keep localhost
  }
  const contact = process.env.DATA_CONTACT_EMAIL ?? (fromEmail?.includes("@") ? fromEmail : `admin@${host}`);
  return `Aheadways reference-data loader (${host}; ${contact})`;
}

export function defaultFetcher(timeoutMs = 180_000): Fetcher {
  const ua = dataUserAgent();
  return (url) => fetch(url, { headers: { "user-agent": ua, accept: "*/*" }, signal: AbortSignal.timeout(timeoutMs) });
}

// ---------------------------------------------------------------------------------------------
// Files
// ---------------------------------------------------------------------------------------------

/** Reads one entry of a zip archive (stored or deflated, zip64 aware). */
export function unzipEntry(zip: Buffer, match: (name: string) => boolean): Buffer | null {
  let eocd = -1;
  for (let i = zip.length - 22; i >= Math.max(0, zip.length - 65_557); i--) {
    if (zip.readUInt32LE(i) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) throw new Error("not a zip archive");
  let count = zip.readUInt16LE(eocd + 10);
  let dir = zip.readUInt32LE(eocd + 16);
  if (dir === 0xffffffff || count === 0xffff) {
    const locator = eocd - 20;
    if (locator < 0 || zip.readUInt32LE(locator) !== 0x07064b50) throw new Error("zip64 locator missing");
    const z64 = Number(zip.readBigUInt64LE(locator + 8));
    count = Number(zip.readBigUInt64LE(z64 + 32));
    dir = Number(zip.readBigUInt64LE(z64 + 48));
  }
  let p = dir;
  for (let n = 0; n < count; n++) {
    if (zip.readUInt32LE(p) !== 0x02014b50) throw new Error("corrupt zip directory");
    const method = zip.readUInt16LE(p + 10);
    let compressed = zip.readUInt32LE(p + 20);
    let size = zip.readUInt32LE(p + 24);
    const nameLen = zip.readUInt16LE(p + 28);
    const extraLen = zip.readUInt16LE(p + 30);
    const commentLen = zip.readUInt16LE(p + 32);
    let local = zip.readUInt32LE(p + 42);
    const name = zip.toString("utf8", p + 46, p + 46 + nameLen);
    if (compressed === 0xffffffff || size === 0xffffffff || local === 0xffffffff) {
      for (let e = p + 46 + nameLen; e < p + 46 + nameLen + extraLen; ) {
        const id = zip.readUInt16LE(e);
        const len = zip.readUInt16LE(e + 2);
        if (id === 1) {
          let q = e + 4;
          if (size === 0xffffffff) (size = Number(zip.readBigUInt64LE(q))), (q += 8);
          if (compressed === 0xffffffff) (compressed = Number(zip.readBigUInt64LE(q))), (q += 8);
          if (local === 0xffffffff) local = Number(zip.readBigUInt64LE(q));
        }
        e += 4 + len;
      }
    }
    if (match(name)) {
      const start = local + 30 + zip.readUInt16LE(local + 26) + zip.readUInt16LE(local + 28);
      const data = zip.subarray(start, start + compressed);
      if (method === 0) return Buffer.from(data);
      if (method === 8) return inflateRawSync(data);
      throw new Error(`unsupported zip compression method ${method}`);
    }
    p += 46 + nameLen + extraLen + commentLen;
  }
  return null;
}

/** Government CSVs are UTF-8 or Windows-1252; strip a BOM either way. */
export function decodeText(buf: Buffer): string {
  const utf8 = buf.toString("utf8");
  const text = utf8.includes("�") ? new TextDecoder("windows-1252").decode(buf) : utf8;
  return text.replace(/^﻿/, "");
}

function csvRows(text: string): Record<string, string>[] {
  const lines = text.split(/\r?\n/).filter((l) => l.trim());
  if (lines.length === 0) return [];
  const header = parseCsvLine(lines[0]).map((h) => h.trim().toUpperCase());
  return lines.slice(1).map((line) => {
    const f = parseCsvLine(line);
    return Object.fromEntries(header.map((h, i) => [h, (f[i] ?? "").trim()]));
  });
}

// ---------------------------------------------------------------------------------------------
// SEC
// ---------------------------------------------------------------------------------------------

export type SecCompany = { cik: number; name: string; ticker: string | null; exchange: string | null };
export type SecSubmission = { sic: number | null; state: string | null; city: string | null; country: string | null };

export function parseSecTickers(json: { fields?: string[]; data?: unknown[][] }): SecCompany[] {
  const fields = json.fields ?? ["cik", "name", "ticker", "exchange"];
  const at = (row: unknown[], f: string) => row[fields.indexOf(f)];
  const out = new Map<number, SecCompany>();
  for (const row of json.data ?? []) {
    const cik = Number(at(row, "cik"));
    const name = String(at(row, "name") ?? "").trim();
    if (!cik || !name || out.has(cik)) continue;
    const ticker = at(row, "ticker");
    const exchange = at(row, "exchange");
    out.set(cik, { cik, name, ticker: ticker ? String(ticker) : null, exchange: exchange ? String(exchange) : null });
  }
  return [...out.values()];
}

/** sub.txt (tab-separated): the SIC code and business address of each filer. */
export function parseSecSubmissions(text: string): Map<number, SecSubmission> {
  const lines = text.split(/\r?\n/);
  const header = (lines[0] ?? "").split("\t").map((h) => h.trim().toLowerCase());
  const col = (name: string) => header.indexOf(name);
  const [cCik, cSic, cState, cCity, cCountry] = [col("cik"), col("sic"), col("stprba"), col("cityba"), col("countryba")];
  if (cCik < 0 || cSic < 0) throw new Error("sub.txt is missing cik or sic columns");
  const out = new Map<number, SecSubmission>();
  for (const line of lines.slice(1)) {
    if (!line) continue;
    const f = line.split("\t");
    const cik = Number(f[cCik]);
    if (!cik) continue;
    const sic = Number(f[cSic]);
    out.set(cik, {
      sic: Number.isFinite(sic) && sic > 0 ? sic : null,
      state: f[cState]?.trim() || null,
      city: f[cCity]?.trim() || null,
      country: f[cCountry]?.trim() || null,
    });
  }
  return out;
}

/** SIC code → org type; "exclude" drops investment vehicles that aren't employers (funds, trusts, SPACs). */
export function sicToType(sic: number | null): OrgType | "exclude" {
  if (sic === null) return "corp";
  const between = (lo: number, hi: number) => sic >= lo && sic <= hi;
  if ([6189, 6722, 6726, 6770].includes(sic)) return "exclude";
  if (between(6020, 6099) || sic === 6141 || sic === 6211) return "bank";
  if (sic === 6282) return "asset_mgmt"; // investment advice
  if (sic === 6221) return "hf"; // commodity contracts dealing
  if (between(6311, 6411)) return "insurance";
  if (between(6500, 6599) || sic === 6798 || sic === 1531) return "real_estate"; // includes REITs and homebuilders
  if (sic === 8742) return "consulting";
  if (sic === 8111) return "law";
  if (sic === 8721) return "accounting";
  if (sic === 8711 || sic === 8712 || between(1600, 1799) || sic === 1540) return "engineering";
  if (between(8000, 8099)) return "health";
  if (between(2833, 2836) || between(3841, 3845) || sic === 3851 || sic === 8731) return "pharma";
  if (between(7370, 7379) || between(3570, 3579) || between(3670, 3679)) return "tech";
  if (between(2710, 2741) || between(4830, 4841) || between(7810, 7829) || between(7900, 7999)) return "media";
  if (between(1310, 1389) || sic === 2911 || between(4900, 4991) || between(1220, 1241)) return "energy";
  if (between(8200, 8299)) return "school";
  if (between(9100, 9899)) return "gov";
  return "corp";
}

/** SIC code → NAICS sector, in the Census range codes used across the app ("31-33", "44-45", "48-49"). */
export function sicToNaics2(sic: number | null): string | null {
  if (sic === null) return null;
  if (sic < 1000) return "11";
  if (sic < 1500) return "21";
  if (sic < 1800) return "23";
  if (sic < 4000) return "31-33";
  if (sic < 4800) return "48-49";
  if (sic < 4900) return "51";
  if (sic < 5000) return "22";
  if (sic < 5200) return "42";
  if (sic >= 5800 && sic < 5900) return "72";
  if (sic < 6000) return "44-45";
  if ((sic >= 6500 && sic < 6600) || sic === 6794 || sic === 6798) return "53";
  if (sic === 6792 || sic === 6795) return "21";
  if (sic < 6800) return "52";
  if (sic < 7100) return "72";
  if ((sic >= 7370 && sic < 7380) || (sic >= 7810 && sic < 7830)) return "51";
  if (sic < 7300) return "81";
  if (sic < 7400) return "54";
  if (sic < 7700) return "81";
  if (sic < 8000) return "71";
  if (sic < 8100) return "62";
  if (sic < 8200) return "54";
  if (sic < 8300) return "61";
  if (sic < 8400) return "62";
  if (sic < 8700) return "81";
  if (sic < 9000) return "54";
  if (sic < 9900) return "92";
  return null;
}

/** Quarters whose Financial Statement Data Sets should exist, newest first. */
export function recentQuarters(now: Date, n = 4): string[] {
  let y = now.getUTCFullYear();
  let q = Math.floor(now.getUTCMonth() / 3) + 1;
  const out: string[] = [];
  for (let i = 0; i < n; i++) {
    q -= 1;
    if (q === 0) (q = 4), (y -= 1);
    out.push(`${y}q${q}`);
  }
  return out;
}

export async function importSec(db: Db, fetcher: Fetcher, now = new Date()): Promise<number> {
  const res = await fetcher("https://www.sec.gov/files/company_tickers_exchange.json");
  if (!res.ok) throw new Error(`SEC company list: HTTP ${res.status}`);
  const listed = parseSecTickers(await res.json()).filter((c) => c.exchange && !/otc/i.test(c.exchange));
  // SIC codes from the two newest quarterly data sets (newer wins).
  const subs = new Map<number, SecSubmission>();
  let found = 0;
  for (const q of recentQuarters(now, 5)) {
    if (found === 2) break;
    const r = await fetcher(`https://www.sec.gov/files/dera/data/financial-statement-data-sets/${q}.zip`);
    if (!r.ok) continue;
    const entry = unzipEntry(Buffer.from(await r.arrayBuffer()), (name) => name.toLowerCase().endsWith("sub.txt"));
    if (!entry) continue;
    for (const [cik, s] of parseSecSubmissions(decodeText(entry))) if (!subs.has(cik)) subs.set(cik, s);
    found++;
  }
  const rows: OrgInput[] = [];
  for (const c of listed) {
    const s = subs.get(c.cik);
    const type = sicToType(s?.sic ?? null);
    if (type === "exclude") continue;
    rows.push({
      externalId: `sec:${c.cik}`,
      name: tidyName(c.name),
      type,
      naics2: sicToNaics2(s?.sic ?? null),
      ticker: c.ticker,
      country: s?.country ?? null,
      state: s?.state ?? null,
      city: s?.city ? tidyName(s.city) : null,
      website: null,
      source: "sec",
      disambiguator: c.ticker ?? String(c.cik),
    });
  }
  return mergeOrgs(db, rows);
}

// ---------------------------------------------------------------------------------------------
// FDIC
// ---------------------------------------------------------------------------------------------

export type FdicBank = { cert: number; name: string; city: string | null; state: string | null; website: string | null };

export function parseFdic(json: { data?: { data?: Record<string, unknown> }[] }): FdicBank[] {
  return (json.data ?? [])
    .map((r) => r.data ?? {})
    .map((d) => ({
      cert: Number(d.CERT),
      name: String(d.NAME ?? "").trim(),
      city: d.CITY ? String(d.CITY).trim() : null,
      state: d.STALP ? String(d.STALP).trim() : null,
      website: d.WEBADDR ? String(d.WEBADDR).trim() : null,
    }))
    .filter((b) => b.cert && b.name);
}

export async function importFdic(db: Db, fetcher: Fetcher): Promise<number> {
  const url = "https://api.fdic.gov/banks/institutions?filters=ACTIVE%3A1&fields=CERT%2CNAME%2CCITY%2CSTALP%2CWEBADDR&limit=10000&format=json";
  const res = await fetcher(url);
  if (!res.ok) throw new Error(`FDIC BankFind: HTTP ${res.status}`);
  const banks = parseFdic(await res.json());
  const rows: OrgInput[] = banks.map((b) => ({
    externalId: `fdic:${b.cert}`,
    name: tidyName(b.name),
    type: "bank",
    naics2: "52",
    ticker: null,
    country: "US",
    state: b.state,
    city: b.city ? tidyName(b.city) : null,
    website: b.website,
    source: "fdic",
    disambiguator: [b.city ? tidyName(b.city) : null, b.state].filter(Boolean).join(", ") || String(b.cert),
    bank: true,
  }));
  return mergeOrgs(db, rows);
}

// ---------------------------------------------------------------------------------------------
// Merge into orgs: curated entries win; lists fill in identifiers and locations.
// ---------------------------------------------------------------------------------------------

export type OrgInput = {
  externalId: string;
  name: string;
  type: OrgType;
  naics2: string | null;
  ticker: string | null;
  country: string | null;
  state: string | null;
  city: string | null;
  website: string | null;
  source: string;
  disambiguator: string;
  bank?: boolean;
};

export async function mergeOrgs(db: Db, rows: OrgInput[]): Promise<number> {
  const existing = await db
    .select({ id: t.orgs.id, name: t.orgs.name, slug: t.orgs.slug, source: t.orgs.source, externalId: t.orgs.externalId, aliases: t.orgs.aliases, ticker: t.orgs.ticker, state: t.orgs.state, city: t.orgs.city, website: t.orgs.website, type: t.orgs.type, naics2: t.orgs.naics2, country: t.orgs.country })
    .from(t.orgs);
  const byExternal = new Map(existing.filter((o) => o.externalId).map((o) => [o.externalId!, o]));
  const byName = new Map(existing.map((o) => [o.name.toLowerCase(), o]));
  // Curated names and aliases first, so a list entry attaches to the hand-picked firm.
  const byKey = new Map<string, (typeof existing)[number]>();
  for (const o of existing.filter((x) => x.source === "curated")) for (const k of [o.name, ...o.aliases].map(orgKey)) if (k && !byKey.has(k)) byKey.set(k, o);
  for (const o of existing) {
    const k = orgKey(o.name);
    if (k && !byKey.has(k)) byKey.set(k, o);
  }
  const usedSlugs = new Set(existing.map((o) => o.slug));
  const usedExternal = new Set(byExternal.keys());
  // Names that appear more than once in this list get their disambiguator ("First State Bank (Ada, OK)").
  const nameCounts = new Map<string, number>();
  for (const r of rows) nameCounts.set(r.name.toLowerCase(), (nameCounts.get(r.name.toLowerCase()) ?? 0) + 1);

  const inserts: (typeof t.orgs.$inferInsert)[] = [];
  let touched = 0;
  for (const r of rows) {
    const keys = r.bank ? bankKeys(r.name) : [orgKey(r.name)];
    const duplicateName = (nameCounts.get(r.name.toLowerCase()) ?? 0) > 1;
    const match =
      byExternal.get(r.externalId) ??
      (duplicateName ? undefined : (byName.get(r.name.toLowerCase()) ?? keys.map((k) => byKey.get(k)).find(Boolean)));
    if (match) {
      if (match.id < 0) continue; // already inserted in this run under the same name
      const patch: Partial<typeof t.orgs.$inferInsert> = {};
      if (!match.externalId && !usedExternal.has(r.externalId)) (patch.externalId = r.externalId), usedExternal.add(r.externalId);
      if (!match.ticker && r.ticker) patch.ticker = r.ticker;
      if (!match.state && r.state) patch.state = r.state;
      if (!match.city && r.city) patch.city = r.city;
      if (!match.country && r.country) patch.country = r.country;
      if (!match.website && r.website) patch.website = r.website;
      if (match.source === r.source) {
        // Our own earlier import: refresh what the list says now.
        if (match.type !== r.type) patch.type = r.type as never;
        if (match.naics2 !== r.naics2) patch.naics2 = r.naics2;
      }
      if (Object.keys(patch).length) {
        await db.update(t.orgs).set(patch).where(eq(t.orgs.id, match.id));
        touched++;
      }
      continue;
    }
    let name = duplicateName ? `${r.name} (${r.disambiguator})` : r.name;
    if (byName.has(name.toLowerCase())) name = `${r.name} (${r.disambiguator})`;
    if (byName.has(name.toLowerCase())) name = `${r.name} (${r.externalId})`;
    if (byName.has(name.toLowerCase()) || usedExternal.has(r.externalId)) continue;
    usedExternal.add(r.externalId);
    const row = {
      name,
      slug: uniqueSlug(name, usedSlugs, `${r.name} ${r.disambiguator}`),
      type: r.type as never,
      naics2: r.naics2,
      aliases: [] as string[],
      source: r.source,
      externalId: r.externalId,
      ticker: r.ticker,
      country: r.country,
      state: r.state,
      city: r.city,
      website: r.website,
    };
    inserts.push(row);
    const placeholder = { ...row, id: -1, aliases: [] as string[], type: r.type as never, externalId: r.externalId };
    byName.set(name.toLowerCase(), placeholder);
    byExternal.set(r.externalId, placeholder);
  }
  await chunked(inserts, 400, (c) => db.insert(t.orgs).values(c));
  return inserts.length + touched;
}

// ---------------------------------------------------------------------------------------------
// CMS hospitals (D-067)
// ---------------------------------------------------------------------------------------------

// Medicare's Hospital General Information list: every U.S. hospital that bills Medicare (about 5,400),
// a U.S. government work. The CSV's address changes with each release, so it's read from the catalog entry.
export const CMS_HOSPITALS_META = "https://data.cms.gov/provider-data/api/1/metastore/schemas/dataset/items/xubh-q36u?show-reference-ids=false";

/** The CSV download address in a CMS catalog entry, wherever the entry nests it. */
export function cmsCsvUrl(meta: unknown): string | null {
  const stack: unknown[] = [meta];
  while (stack.length) {
    const v = stack.pop();
    if (typeof v === "string") continue;
    if (Array.isArray(v)) stack.push(...v);
    else if (v && typeof v === "object") {
      for (const [k, x] of Object.entries(v)) {
        if (typeof x === "string" && /^downloadurl$/i.test(k) && /\.csv(\?|$)/i.test(x)) return x;
        if (typeof x === "object") stack.push(x);
      }
    }
  }
  return null;
}

export type CmsHospital = { id: string; name: string; city: string | null; state: string | null };

/** Hospital General Information CSV. Column names have varied across releases, so they're matched loosely. */
export function parseCmsHospitals(text: string): CmsHospital[] {
  const lines = text.replace(/^\uFEFF/, "").split(/\r?\n/).filter((l) => l.trim());
  if (!lines.length) return [];
  const header = parseCsvLine(lines[0]).map((h) => h.toLowerCase().replace(/[^a-z0-9]/g, ""));
  const col = (...names: string[]) => header.findIndex((h) => names.includes(h));
  const [cId, cName, cCity, cState] = [col("facilityid", "providerid", "ccn", "cmscertificationnumberccn"), col("facilityname", "hospitalname"), col("citytown", "city"), col("state")];
  if (cId < 0 || cName < 0) throw new Error("Hospital General Information is missing its ID or name column");
  return lines
    .slice(1)
    .map((l) => parseCsvLine(l))
    .map((f) => ({ id: (f[cId] ?? "").trim(), name: (f[cName] ?? "").replace(/\s+/g, " ").trim(), city: cCity >= 0 ? (f[cCity] ?? "").trim() || null : null, state: cState >= 0 ? (f[cState] ?? "").trim() || null : null }))
    .filter((h) => h.id && h.name);
}

export async function importCms(db: Db, fetcher: Fetcher): Promise<number> {
  const meta = await fetcher(CMS_HOSPITALS_META);
  if (!meta.ok) throw new Error(`CMS catalog: HTTP ${meta.status}`);
  const url = cmsCsvUrl(await meta.json());
  if (!url) throw new Error("CMS catalog: no CSV download listed");
  const res = await fetcher(url);
  if (!res.ok) throw new Error(`CMS hospitals: HTTP ${res.status}`);
  const hospitals = parseCmsHospitals(await res.text());
  if (hospitals.length < 1000) throw new Error(`CMS hospitals: unexpectedly few rows (${hospitals.length})`);
  return mergeOrgs(
    db,
    hospitals.map((h) => ({
      externalId: `cms:${h.id}`,
      name: tidyName(h.name),
      type: "health",
      naics2: "62",
      ticker: null,
      country: "US",
      state: h.state,
      city: h.city ? tidyName(h.city) : null,
      website: null,
      source: "cms",
      disambiguator: [h.city ? tidyName(h.city) : null, h.state].filter(Boolean).join(", ") || h.id,
    })),
  );
}

// ---------------------------------------------------------------------------------------------
// IPEDS
// ---------------------------------------------------------------------------------------------

export function tierFromAdmissionRate(rate: number | null): number {
  if (rate === null || !Number.isFinite(rate)) return 4;
  if (rate < 0.1) return 1;
  if (rate < 0.25) return 2;
  if (rate < 0.5) return 3;
  return 4;
}

export type IpedsSchool = { unitid: string; name: string; city: string | null; state: string | null; website: string | null; opeid: string | null };

/** HD (directory) file: active, degree-granting institutions. */
export function parseIpedsDirectory(text: string): IpedsSchool[] {
  return csvRows(text)
    .filter((r) => r.UNITID && r.INSTNM && (r.CYACTIVE ?? "1") === "1" && (r.DEGGRANT ?? "1") === "1")
    .map((r) => ({
      unitid: r.UNITID,
      name: r.INSTNM.replace(/\s+/g, " ").trim(),
      city: r.CITY || null,
      state: r.STABBR || null,
      website: r.WEBADDR || null,
      opeid: r.OPEID && /^\d+$/.test(r.OPEID) && Number(r.OPEID) > 0 ? r.OPEID.padStart(8, "0") : null,
    }));
}

/** ADM (admissions) file: admission rate per institution. */
export function parseIpedsAdmissions(text: string): Map<string, number> {
  const out = new Map<string, number>();
  for (const r of csvRows(text)) {
    const applied = Number(r.APPLCN);
    const admitted = Number(r.ADMSSN);
    if (r.UNITID && applied > 0 && admitted >= 0) out.set(r.UNITID, admitted / applied);
  }
  return out;
}

async function ipedsFile(fetcher: Fetcher, file: string): Promise<string | null> {
  const r = await fetcher(`https://nces.ed.gov/ipeds/datacenter/data/${file}.zip`);
  if (!r.ok) return null;
  const zip = Buffer.from(await r.arrayBuffer());
  // A revised file (_rv) supersedes the original when both are in the archive.
  const entry = unzipEntry(zip, (n) => /_rv\.csv$/i.test(n)) ?? unzipEntry(zip, (n) => /\.csv$/i.test(n));
  return entry ? decodeText(entry) : null;
}

export async function importIpeds(db: Db, fetcher: Fetcher, now = new Date()): Promise<number> {
  let schools: IpedsSchool[] = [];
  let admissions = new Map<string, number>();
  for (let year = now.getUTCFullYear() - 1; year >= now.getUTCFullYear() - 4 && schools.length === 0; year--) {
    const hd = await ipedsFile(fetcher, `HD${year}`);
    if (!hd) continue;
    schools = parseIpedsDirectory(hd);
    for (let y = year; y >= year - 2 && admissions.size === 0; y--) {
      const adm = await ipedsFile(fetcher, `ADM${y}`);
      if (adm) admissions = parseIpedsAdmissions(adm);
    }
  }
  if (schools.length === 0) throw new Error("IPEDS directory file not found for recent years");
  return mergeSchools(db, schools, admissions);
}

export async function mergeSchools(db: Db, rows: IpedsSchool[], admissions: Map<string, number>): Promise<number> {
  const existing = await db
    .select({ id: t.schools.id, name: t.schools.name, slug: t.schools.slug, country: t.schools.country, unitid: t.schools.unitid, opeid: t.schools.opeid, domains: t.schools.domains })
    .from(t.schools);
  const byUnitid = new Map(existing.filter((s) => s.unitid).map((s) => [s.unitid!, s]));
  const byOpeid = new Map(existing.filter((s) => s.opeid).map((s) => [s.opeid!, s]));
  const byDomain = new Map<string, (typeof existing)[number]>();
  for (const s of existing) for (const d of s.domains) if (!byDomain.has(d)) byDomain.set(d, s);
  const byName = new Map(existing.filter((s) => s.country === "US").map((s) => [s.name.toLowerCase(), s]));
  const usedSlugs = new Set(existing.map((s) => s.slug));
  const usedOpeids = new Set(byOpeid.keys());
  const claimed = new Set<number>(); // one IPEDS row per existing school
  const inserts: (typeof t.schools.$inferInsert)[] = [];
  let touched = 0;
  for (const r of rows) {
    const domain = domainOf(r.website);
    const tier = tierFromAdmissionRate(admissions.get(r.unitid) ?? null);
    const candidates = [byUnitid.get(r.unitid), r.opeid ? byOpeid.get(r.opeid) : undefined, domain ? byDomain.get(domain) : undefined, byName.get(r.name.toLowerCase())];
    const match = candidates.find((c) => c && !claimed.has(c.id));
    const website = r.website ? (r.website.includes("://") ? r.website : `https://${r.website}`) : null;
    if (match) {
      claimed.add(match.id);
      const opeid = r.opeid && (match.opeid === r.opeid || !usedOpeids.has(r.opeid)) ? r.opeid : match.opeid;
      if (opeid) usedOpeids.add(opeid);
      const domains = domain && !match.domains.includes(domain) ? [...match.domains, domain] : match.domains;
      await db
        .update(t.schools)
        .set({ name: r.name, unitid: r.unitid, opeid, country: "US", state: r.state, city: r.city, website, domains, tierCluster: tier, source: "ipeds" })
        .where(eq(t.schools.id, match.id));
      touched++;
      continue;
    }
    const opeid = r.opeid && !usedOpeids.has(r.opeid) ? r.opeid : null;
    if (opeid) usedOpeids.add(opeid);
    inserts.push({
      name: r.name,
      slug: uniqueSlug(r.name, usedSlugs, `${r.name} ${r.state ?? ""}`, `${r.name} ${r.city ?? ""} ${r.state ?? ""}`),
      unitid: r.unitid,
      opeid,
      country: "US",
      state: r.state,
      city: r.city,
      website,
      domains: domain ? [domain] : [],
      tierCluster: tier,
      source: "ipeds",
    });
  }
  await chunked(inserts, 500, (c) => db.insert(t.schools).values(c));
  return inserts.length + touched;
}
