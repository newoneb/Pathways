// Reference data: the curated firm supplement and the world universities list (both bundled in
// db/seed), plus the shared matching helpers the official U.S. imports use (lib/official.ts).
// Loads are idempotent and versioned in data_imports, so a deploy re-runs them only when the data changed.
import { createHash } from "node:crypto";
import { and, eq } from "drizzle-orm";
import * as t from "../db/schema";
import firmsFile from "../db/seed/firms.json";
import universitiesFile from "../db/seed/universities.json";
import type { Db } from "./db";
import { slugify } from "./slug";

// ---------------------------------------------------------------------------------------------
// Matching helpers
// ---------------------------------------------------------------------------------------------

const LEGAL_WORDS = /\b(the|inc|incorporated|corp|corporation|co|company|cos|ltd|limited|llc|llp|lp|plc|ag|sa|nv|se|bv|gmbh|holdings?|group|n a|na|national association|fsb)\b/g;

/** A loose key for matching the same organization across lists: no case, accents, punctuation or legal suffixes. */
export function orgKey(name: string): string {
  return name
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/\./g, "") // "S.A." → "sa", "J.P." → "jp"
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, " ")
    .replace(LEGAL_WORDS, " ")
    .replace(/\band\s*$/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** Bank names add "Bank", "Bank and Trust" or "Trust Company" to the brand people use. */
export function bankKeys(name: string): string[] {
  const k = orgKey(name);
  const short = k.replace(/\b(bank and trust|trust company|bank|bancorp|bancshares|financial|savings|usa|us)\b/g, " ").replace(/\s+/g, " ").trim();
  return short && short !== k ? [k, short] : [k];
}

/** Hostname without "www.", from a URL or a bare domain. */
export function domainOf(url: string | null | undefined): string | null {
  if (!url) return null;
  const raw = url.trim().toLowerCase();
  if (!raw) return null;
  try {
    const host = new URL(raw.includes("://") ? raw : `https://${raw}`).hostname;
    return host.replace(/^www\d?\./, "") || null;
  } catch {
    return null;
  }
}

/** All-caps names from government lists read better in title case; mixed-case names are kept. */
export function tidyName(name: string): string {
  const n = name.replace(/\s+/g, " ").trim();
  if (n.length <= 4 || n !== n.toUpperCase() || !/[A-Z]{3}/.test(n)) return n;
  const small = new Set(["of", "and", "the", "for", "in", "at", "de", "la"]);
  const keepUpper = /^(LLC|LLP|LP|PLC|AG|SA|NV|USA|US|UK|II|III|IV|NA|REIT|ETF|AI|IT|HR|ADR|BDC|CBS|NBC|IBM|AT&T)$/;
  return n
    .toLowerCase()
    .split(" ")
    .map((w, i) => {
      const up = w.toUpperCase();
      if (keepUpper.test(up.replace(/[.,]/g, ""))) return up;
      if (i > 0 && small.has(w)) return w;
      return w.replace(/(^|[-/&'(])([a-z])/g, (_m, p: string, c: string) => p + c.toUpperCase());
    })
    .join(" ");
}

export function uniqueSlug(base: string, used: Set<string>, ...fallbacks: string[]): string {
  const candidates = [base, ...fallbacks].map((s) => slugify(s)).filter(Boolean);
  for (const c of candidates) {
    if (!used.has(c)) {
      used.add(c);
      return c;
    }
  }
  const root = candidates[0] || "org";
  for (let i = 2; ; i++) {
    const c = `${root}-${i}`;
    if (!used.has(c)) {
      used.add(c);
      return c;
    }
  }
}

export async function chunked<T>(rows: T[], size: number, fn: (chunk: T[]) => Promise<unknown>) {
  for (let i = 0; i < rows.length; i += size) await fn(rows.slice(i, i + size));
}

// ---------------------------------------------------------------------------------------------
// data_imports bookkeeping
// ---------------------------------------------------------------------------------------------

export async function lastImport(db: Db, source: string) {
  const [row] = await db.select().from(t.dataImports).where(eq(t.dataImports.source, source));
  return row ?? null;
}

export async function recordImport(db: Db, source: string, version: string, rows: number, status: "ok" | "failed" | "skipped", message?: string) {
  const values = { source, version, rows, status, message: message?.slice(0, 500) ?? null, importedAt: new Date() };
  await db.insert(t.dataImports).values(values).onConflictDoUpdate({ target: t.dataImports.source, set: values });
}

async function loadedVersion(db: Db, source: string, version: string): Promise<boolean> {
  const [row] = await db
    .select({ v: t.dataImports.version })
    .from(t.dataImports)
    .where(and(eq(t.dataImports.source, source), eq(t.dataImports.version, version), eq(t.dataImports.status, "ok")));
  return Boolean(row);
}

const hash = (v: unknown) => createHash("sha1").update(JSON.stringify(v)).digest("hex").slice(0, 12);

// ---------------------------------------------------------------------------------------------
// Curated firms (db/seed/firms.json)
// ---------------------------------------------------------------------------------------------

type FirmRow = [string, string, string | null, string[]];

export async function seedCuratedFirms(db: Db): Promise<{ inserted: number; updated: number; skipped: boolean }> {
  const firms = firmsFile.firms as FirmRow[];
  const version = hash(firms);
  if (await loadedVersion(db, "curated-firms", version)) return { inserted: 0, updated: 0, skipped: true };

  const existing = await db.select({ id: t.orgs.id, name: t.orgs.name, slug: t.orgs.slug, source: t.orgs.source }).from(t.orgs);
  const byName = new Map(existing.map((o) => [o.name.toLowerCase(), o]));
  const byKey = new Map(existing.map((o) => [orgKey(o.name), o]));
  const usedSlugs = new Set(existing.map((o) => o.slug));
  const inserts: (typeof t.orgs.$inferInsert)[] = [];
  let updated = 0;
  for (const [name, type, naics2, aliases] of firms) {
    const match = byName.get(name.toLowerCase()) ?? byKey.get(orgKey(name));
    if (match) {
      // Same name: refresh our own entry. A list import under another name becomes curated.
      if (match.id > 0 && (match.name.toLowerCase() === name.toLowerCase() || match.source !== "curated")) {
        await db.update(t.orgs).set({ name, type: type as never, naics2, aliases, source: "curated" }).where(eq(t.orgs.id, match.id));
        updated++;
      }
      continue;
    }
    inserts.push({ name, slug: uniqueSlug(name, usedSlugs), type: type as never, naics2, aliases, source: "curated" });
    byName.set(name.toLowerCase(), { id: -1, name, slug: "", source: "curated" });
  }
  await chunked(inserts, 400, (c) => db.insert(t.orgs).values(c));
  await recordImport(db, "curated-firms", version, firms.length, "ok");
  return { inserted: inserts.length, updated, skipped: false };
}

// ---------------------------------------------------------------------------------------------
// World universities (db/seed/universities.json, from Hipo's MIT-licensed list)
// ---------------------------------------------------------------------------------------------

type UniRow = [string, string, string | null, string | null, string | null];

export async function seedWorldUniversities(db: Db): Promise<{ inserted: number; updated: number; skipped: boolean }> {
  const rows = universitiesFile.universities as UniRow[];
  const version = `${universitiesFile._retrieved}:${rows.length}`;
  if (await loadedVersion(db, "world-universities", version)) return { inserted: 0, updated: 0, skipped: true };

  const existing = await db.select({ id: t.schools.id, name: t.schools.name, slug: t.schools.slug, country: t.schools.country, domains: t.schools.domains, website: t.schools.website }).from(t.schools);
  const byNameCountry = new Map(existing.map((s) => [`${s.name.toLowerCase()}|${s.country}`, s]));
  const byDomain = new Map<string, (typeof existing)[number]>();
  for (const s of existing) for (const d of s.domains) byDomain.set(d, s);
  const usedSlugs = new Set(existing.map((s) => s.slug));
  const inserts: (typeof t.schools.$inferInsert)[] = [];
  let updated = 0;
  for (const [name, country, region, domain, website] of rows) {
    const match = byNameCountry.get(`${name.toLowerCase()}|${country}`) ?? (domain ? byDomain.get(domain) : undefined);
    if (match) {
      if (domain && !match.domains.includes(domain)) {
        if (match.id > 0) {
          match.domains = [...match.domains, domain];
          await db.update(t.schools).set({ domains: match.domains, website: match.website ?? website }).where(eq(t.schools.id, match.id));
          updated++;
        } else {
          match.domains.push(domain); // a row inserted later in this run: same array as its insert
        }
      }
      continue;
    }
    const region2 = country === "US" ? null : region; // U.S. states come from IPEDS as two-letter codes
    const insert = { name, slug: uniqueSlug(name, usedSlugs, `${name} ${country}`), country, state: region2, website, domains: domain ? [domain] : [], source: "world-universities" };
    inserts.push(insert);
    // A pending row shares its domains array with the insert, so later matches extend it.
    const row = { id: -1, name, slug: insert.slug, country, domains: insert.domains, website };
    byNameCountry.set(`${name.toLowerCase()}|${country}`, row);
    if (domain) byDomain.set(domain, row);
  }
  await chunked(inserts, 500, (c) => db.insert(t.schools).values(c));
  await recordImport(db, "world-universities", version, rows.length, "ok");
  return { inserted: inserts.length, updated, skipped: false };
}
