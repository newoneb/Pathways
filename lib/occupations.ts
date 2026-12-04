// O*NET occupations and lay job titles (D-067). O*NET is the U.S. Department of Labor's occupation database:
// about 1,000 occupations and 50,000+ job titles people actually use ("Staff Nurse", "City Planner").
// Licensed CC BY 4.0: "This page includes information from the O*NET 31.0 Database by the U.S. Department
// of Labor, Employment and Training Administration (USDOL/ETA). Used under the CC BY 4.0 license."
// Loaded at deploy (scripts/import-reference.ts); a title no rule recognizes is looked up here before it
// would go to manual review, and becomes a role filed under its O*NET occupation.
import { asc, eq, sql } from "drizzle-orm";
import * as t from "../db/schema";
import type { Db } from "./db";
import type { Fetcher } from "./official";
import { parseCsvLine } from "./census";
import { roleLevel } from "./roles";
import { slugify } from "./slug";

export const ONET_PAGE = "https://www.onetcenter.org/database.html";
export const ONET_FALLBACK_VERSION = "31_0";
const onetCsv = (version: string, file: string) => `https://www.onetcenter.org/dl_files/database/db_${version}_csv/${file}`;

/** "Registered Nurse (RN)" → "registered nurse rn". The key titles are matched on. */
export function titleKey(title: string): string {
  return title
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** The newest database version linked from the O*NET download page ("31_0"), or null. */
export function onetVersion(html: string): string | null {
  let best: [number, number] | null = null;
  for (const m of html.matchAll(/db_(\d+)_(\d+)_(?:csv|excel|text|mysql|mssql|oracle)/g)) {
    const v: [number, number] = [Number(m[1]), Number(m[2])];
    if (!best || v[0] > best[0] || (v[0] === best[0] && v[1] > best[1])) best = v;
  }
  return best ? `${best[0]}_${best[1]}` : null;
}

/** CSV rows keyed by header names squashed to letters and digits ("O*NET-SOC Code" → "onetsoccode"). */
function rowsOf(text: string): Record<string, string>[] {
  const lines = text.replace(/^﻿/, "").split(/\r?\n/).filter((l) => l.trim());
  if (!lines.length) return [];
  const header = parseCsvLine(lines[0]).map((h) => h.toLowerCase().replace(/[^a-z0-9]/g, ""));
  return lines.slice(1).map((line) => {
    const f = parseCsvLine(line);
    return Object.fromEntries(header.map((h, i) => [h, (f[i] ?? "").trim()]));
  });
}
const SOC = /^\d{2}-\d{4}\.\d{2}$/;

export function parseOnetOccupations(text: string): { soc: string; title: string }[] {
  return rowsOf(text)
    .map((r) => ({ soc: r.onetsoccode ?? r.code ?? "", title: r.title ?? "" }))
    .filter((o) => SOC.test(o.soc) && o.title);
}

/** Job titles (and their short forms, like "RN"), one row per title. Older releases call the column "Alternate Title". */
export function parseOnetTitles(text: string): { soc: string; title: string }[] {
  const out: { soc: string; title: string }[] = [];
  for (const r of rowsOf(text)) {
    const soc = r.onetsoccode ?? "";
    if (!SOC.test(soc)) continue;
    for (const title of [r.jobtitle ?? r.alternatetitle ?? r.reportedjobtitle ?? "", r.shorttitle ?? ""]) {
      if (title && title.length <= 120) out.push({ soc, title });
    }
  }
  return out;
}

export async function importOnet(db: Db, fetcher: Fetcher): Promise<number> {
  let version = ONET_FALLBACK_VERSION;
  try {
    const page = await fetcher(ONET_PAGE);
    if (page.ok) version = onetVersion(await page.text()) ?? version;
  } catch {
    // keep the fallback version
  }
  const [occRes, titleRes] = await Promise.all([fetcher(onetCsv(version, "occupation_data.csv")), fetcher(onetCsv(version, "job_titles.csv"))]);
  if (!occRes.ok) throw new Error(`O*NET occupations: HTTP ${occRes.status}`);
  if (!titleRes.ok) throw new Error(`O*NET job titles: HTTP ${titleRes.status}`);
  const occupations = parseOnetOccupations(await occRes.text());
  const titles = parseOnetTitles(await titleRes.text());
  if (occupations.length < 500 || titles.length < 5000) throw new Error(`O*NET ${version}: unexpectedly small (${occupations.length} occupations, ${titles.length} titles)`);
  return loadOccupations(db, occupations, titles);
}

/** Replaces the occupation tables with a fresh copy. */
export async function loadOccupations(db: Db, occupations: { soc: string; title: string }[], titles: { soc: string; title: string }[]): Promise<number> {
  const known = new Set(occupations.map((o) => o.soc));
  await db.delete(t.occupationTitles);
  for (let i = 0; i < occupations.length; i += 500) {
    const chunk = occupations.slice(i, i + 500).map((o) => ({ socCode: o.soc, title: o.title }));
    await db.insert(t.occupations).values(chunk).onConflictDoUpdate({ target: t.occupations.socCode, set: { title: sql`excluded.title` } });
  }
  const seen = new Set<string>();
  const rows = titles
    .filter((x) => known.has(x.soc))
    .map((x) => ({ titleKey: titleKey(x.title), title: x.title, socCode: x.soc }))
    .filter((x) => x.titleKey && !seen.has(`${x.titleKey}|${x.socCode}`) && seen.add(`${x.titleKey}|${x.socCode}`));
  for (let i = 0; i < rows.length; i += 1000) await db.insert(t.occupationTitles).values(rows.slice(i, i + 1000));
  return occupations.length + rows.length;
}

/**
 * A role for a typed title that O*NET knows. When one of our roles is the only one filed under that occupation
 * ("Urban Planner"), it's used; otherwise a role named after the O*NET title is added under the occupation,
 * so "Sommelier" or "Securities Analyst" lands somewhere sensible instead of in the review queue.
 */
export async function roleFromOccupation(db: Db, title: string): Promise<number | null> {
  const key = titleKey(title);
  if (!key) return null;
  const hits = await db
    .select({ soc: t.occupationTitles.socCode, title: t.occupationTitles.title, occupation: t.occupations.title })
    .from(t.occupationTitles)
    .innerJoin(t.occupations, eq(t.occupations.socCode, t.occupationTitles.socCode))
    .where(eq(t.occupationTitles.titleKey, key))
    .orderBy(asc(t.occupationTitles.socCode));
  if (!hits.length) return null;
  // A title filed under several occupations is ambiguous; the first (lowest code) is O*NET's broadest match.
  const hit = hits[0];
  const soc = hit.soc.slice(0, 7);
  const ours = await db.select({ id: t.roles.id, family: t.roles.family }).from(t.roles).where(eq(t.roles.socCode, soc));
  const families = new Set(ours.map((r) => r.family));
  if (families.size === 1) {
    const [only] = await db.select({ id: t.roles.id }).from(t.roles).where(eq(t.roles.socCode, soc)).orderBy(asc(t.roles.seniorityLevel)).limit(1);
    return only.id;
  }
  const name = hit.title.trim();
  const [existing] = await db.select({ id: t.roles.id }).from(t.roles).where(eq(t.roles.name, name));
  if (existing) return existing.id;
  const base = slugify(name) || `occupation-${soc}`;
  const [slugTaken] = await db.select({ id: t.roles.id }).from(t.roles).where(eq(t.roles.slug, base));
  await db
    .insert(t.roles)
    .values({ name, slug: slugTaken ? `${base}-${soc.replace(/[^0-9]/g, "")}` : base, family: hit.occupation.toLowerCase(), socCode: soc, seniorityLevel: roleLevel(title) ?? 1 })
    .onConflictDoNothing();
  const [row] = await db.select({ id: t.roles.id }).from(t.roles).where(eq(t.roles.name, name));
  return row?.id ?? null;
}
