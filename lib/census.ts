// Census public data (spec §15): PSEO via the Census API, J2J origin-destination via LEHD CSVs.
// Parsing is pure and unit-tested; network calls live in scripts/ingest-*.ts.
// Variable names were checked against the API's variables.html pages before writing this.
import { and, desc, eq, sql } from "drizzle-orm";
import * as t from "../db/schema";
import type { Db } from "./db";
import { naicsLabel } from "./taxonomy";

export const PSEO_FLOWS_URL = "https://api.census.gov/data/timeseries/pseo/flows";
export const PSEO_EARNINGS_URL = "https://api.census.gov/data/timeseries/pseo/earnings";
export const PSEO_FLOW_VARS = ["INSTITUTION", "DEGREE_LEVEL", "CIPCODE", "GRAD_COHORT", "NAICS", "DIVISION", "Y1_GRADS_EMP", "Y5_GRADS_EMP", "Y10_GRADS_EMP"];
export const PSEO_EARNING_VARS = ["INSTITUTION", "DEGREE_LEVEL", "CIPCODE", "GRAD_COHORT", "Y1_P25_EARNINGS", "Y1_P50_EARNINGS", "Y1_P75_EARNINGS", "Y5_P50_EARNINGS", "Y10_P50_EARNINGS"];

/** The Census API returns [header, ...rows] as arrays of strings. */
export function censusRowsToObjects(json: unknown): Record<string, string | null>[] {
  if (!Array.isArray(json) || json.length < 1 || !Array.isArray(json[0])) throw new Error("Unexpected Census API response");
  const [header, ...rows] = json as (string | null)[][];
  return rows.map((row) => Object.fromEntries(header.map((h, i) => [String(h), row[i] ?? null])));
}

/** Census suppresses small cells with null or negative sentinels; treat those as missing. */
export const censusInt = (v: string | null | undefined): number | null => {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) && n >= 0 ? Math.round(n) : null;
};

export function pseoFlowRows(objects: Record<string, string | null>[]) {
  return objects
    .filter((o) => o.INSTITUTION && o.NAICS && o.NAICS !== "00")
    .map((o) => ({
      opeid: String(o.INSTITUTION),
      degreeLevel: String(o.DEGREE_LEVEL ?? ""),
      cipCode: String(o.CIPCODE ?? ""),
      gradCohort: String(o.GRAD_COHORT ?? ""),
      naics2: String(o.NAICS),
      censusDivision: o.DIVISION ?? null,
      y1GradsEmp: censusInt(o.Y1_GRADS_EMP),
      y5GradsEmp: censusInt(o.Y5_GRADS_EMP),
      y10GradsEmp: censusInt(o.Y10_GRADS_EMP),
    }));
}

export function pseoEarningRows(objects: Record<string, string | null>[]) {
  return objects
    .filter((o) => o.INSTITUTION)
    .map((o) => ({
      opeid: String(o.INSTITUTION),
      degreeLevel: String(o.DEGREE_LEVEL ?? ""),
      cipCode: String(o.CIPCODE ?? ""),
      gradCohort: String(o.GRAD_COHORT ?? ""),
      y1P25: censusInt(o.Y1_P25_EARNINGS),
      y1P50: censusInt(o.Y1_P50_EARNINGS),
      y1P75: censusInt(o.Y1_P75_EARNINGS),
      y5P50: censusInt(o.Y5_P50_EARNINGS),
      y10P50: censusInt(o.Y10_P50_EARNINGS),
    }));
}

/** Minimal RFC 4180 CSV line parser (quoted fields, doubled quotes). */
export function parseCsvLine(line: string): string[] {
  const out: string[] = [];
  let cur = "";
  let q = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (q) {
      if (c === '"' && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else if (c === '"') q = false;
      else cur += c;
    } else if (c === '"') q = true;
    else if (c === ",") {
      out.push(cur);
      cur = "";
    } else cur += c;
  }
  out.push(cur);
  return out;
}

/**
 * J2J origin-destination rows (LEHD j2jod files, e.g. j2jod_us_d_f_gn_ns_oslp_u.csv): industry_orig →
 * industry flows per year/quarter. Header-driven, so column order changes don't break ingestion.
 * `flowColumn` defaults to EE (employer-to-employer flows).
 */
export function j2jRow(header: string[], fields: string[], flowColumn = "EE") {
  const col = (name: string) => {
    const i = header.indexOf(name);
    return i >= 0 ? fields[i] : undefined;
  };
  const origin = col("industry_orig");
  const dest = col("industry");
  const flows = censusInt(col(flowColumn));
  if (!origin || !dest || origin === "00" || dest === "00" || flows === null) return null;
  const geoOrig = col("geography_orig");
  const geo = col("geography");
  const metro = (g?: string) => (g && g.length === 5 ? g : null); // CBSA codes are 5 digits; national/state rows aren't
  return {
    originNaics2: origin,
    destNaics2: dest,
    originCbsa: metro(geoOrig),
    destCbsa: metro(geo),
    yearQuarter: `${col("year")}Q${col("quarter")}`,
    flows,
  };
}

// ---------- Read side: Census panels (always labeled with their source) ----------

export const PSEO_SOURCE = "U.S. Census Bureau, Post-Secondary Employment Outcomes (PSEO). Partial coverage: partner institutions only.";
export const J2J_SOURCE = "U.S. Census Bureau, LEHD Job-to-Job Flows (J2J).";

/** Industries where a school's graduates work one year out (latest cohort), as shares. */
export async function pseoIndustriesForSchool(db: Db, opeid: string, cip2?: string) {
  const rows = await db
    .select({ naics2: t.censusPseoFlows.naics2, emp: sql<number>`sum(${t.censusPseoFlows.y1GradsEmp})::int`, cohort: t.censusPseoFlows.gradCohort })
    .from(t.censusPseoFlows)
    .where(and(eq(t.censusPseoFlows.opeid, opeid), cip2 ? sql`left(${t.censusPseoFlows.cipCode}, 2) = ${cip2}` : undefined))
    .groupBy(t.censusPseoFlows.naics2, t.censusPseoFlows.gradCohort)
    .orderBy(desc(t.censusPseoFlows.gradCohort));
  if (rows.length === 0) return null;
  const cohort = rows[0].cohort;
  const latest = rows.filter((r) => r.cohort === cohort && r.emp && r.naics2);
  const total = latest.reduce((s, r) => s + Number(r.emp), 0);
  if (total <= 0) return null;
  return {
    cohort,
    source: PSEO_SOURCE,
    items: latest
      .map((r) => ({ naics2: r.naics2!, label: naicsLabel(r.naics2!), pct: Math.round((Number(r.emp) / total) * 100) }))
      .filter((i) => i.pct >= 1)
      .sort((a, b) => b.pct - a.pct)
      .slice(0, 6),
  };
}

/** Where workers in an industry move next (national, latest quarter available). */
export async function j2jDestinations(db: Db, originNaics2: string) {
  const [latest] = await db.select({ yq: t.censusJ2jFlows.yearQuarter }).from(t.censusJ2jFlows).orderBy(desc(t.censusJ2jFlows.yearQuarter)).limit(1);
  if (!latest) return null;
  const rows = await db
    .select({ dest: t.censusJ2jFlows.destNaics2, flows: sql<number>`sum(${t.censusJ2jFlows.flows})::int` })
    .from(t.censusJ2jFlows)
    .where(and(eq(t.censusJ2jFlows.originNaics2, originNaics2), eq(t.censusJ2jFlows.yearQuarter, latest.yq), sql`${t.censusJ2jFlows.originCbsa} is null`))
    .groupBy(t.censusJ2jFlows.destNaics2);
  const total = rows.reduce((s, r) => s + Number(r.flows), 0);
  if (total <= 0) return null;
  return {
    quarter: latest.yq,
    source: J2J_SOURCE,
    items: rows
      .map((r) => ({ naics2: r.dest, label: naicsLabel(r.dest), pct: Math.round((Number(r.flows) / total) * 100) }))
      .sort((a, b) => b.pct - a.pct)
      .slice(0, 6),
  };
}
