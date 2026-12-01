// Imports U.S. schools with their federal OPEIDs from the College Scorecard institution file
// (spec §15: "Schools come from the federal school list with OPEIDs").
//   1. Download "Most-Recent-Cohorts-Institution.csv" from https://collegescorecard.ed.gov/data/
//   2. npm run import:schools -- path/to/Most-Recent-Cohorts-Institution.csv
// Keeps bachelor's-granting schools (PREDDEG = 3 or HIGHDEG >= 3). tier_cluster is a similarity bucket
// from the admission rate (ADM_RATE), never shown as a ranking.
import { createReadStream } from "node:fs";
import { createInterface } from "node:readline";
import { eq } from "drizzle-orm";
import * as t from "../db/schema";
import { parseCsvLine } from "../lib/census";
import { getDb } from "../lib/db";
import { slugify } from "../lib/slug";

export function tierFromAdmissionRate(rate: number | null): number {
  if (rate === null || !Number.isFinite(rate)) return 4;
  if (rate < 0.1) return 1;
  if (rate < 0.25) return 2;
  if (rate < 0.5) return 3;
  return 4;
}

async function main() {
  const file = process.argv[2];
  if (!file) throw new Error("usage: npm run import:schools -- <Most-Recent-Cohorts-Institution.csv>");
  const db = await getDb();
  const lines = createInterface({ input: createReadStream(file), crlfDelay: Infinity });
  let header: string[] | null = null;
  let imported = 0;
  const usedSlugs = new Set((await db.select({ slug: t.schools.slug }).from(t.schools)).map((s) => s.slug));
  for await (const line of lines) {
    const fields = parseCsvLine(line);
    if (!header) {
      header = fields.map((h) => h.replace(/^﻿/, ""));
      for (const need of ["OPEID", "INSTNM", "STABBR", "ADM_RATE"]) if (!header.includes(need)) throw new Error(`Column ${need} missing: is this the Scorecard institution file?`);
      continue;
    }
    const col = (name: string) => fields[header!.indexOf(name)];
    const opeid = col("OPEID")?.trim();
    const name = col("INSTNM")?.trim();
    const preddeg = Number(col("PREDDEG"));
    const highdeg = Number(col("HIGHDEG"));
    if (!opeid || !name || opeid === "NULL" || !(preddeg === 3 || highdeg >= 3)) continue;
    const rate = Number(col("ADM_RATE"));
    const state = col("STABBR")?.trim() || null;
    const [existing] = await db.select({ id: t.schools.id }).from(t.schools).where(eq(t.schools.opeid, opeid.padStart(8, "0")));
    const values = { name, state, opeid: opeid.padStart(8, "0"), tierCluster: tierFromAdmissionRate(Number.isFinite(rate) && col("ADM_RATE") !== "NULL" ? rate : null) };
    if (existing) {
      await db.update(t.schools).set(values).where(eq(t.schools.id, existing.id));
    } else {
      let slug = slugify(name);
      if (usedSlugs.has(slug)) slug = slugify(`${name} ${state ?? ""} ${opeid}`);
      usedSlugs.add(slug);
      await db.insert(t.schools).values({ ...values, slug }).onConflictDoNothing();
    }
    if (++imported % 500 === 0) console.log(`${imported} schools…`);
  }
  console.log(`imported ${imported} schools`);
}

if (process.argv[1]?.includes("import-schools")) {
  main().then(
    () => process.exit(0),
    (err) => {
      console.error(err);
      process.exit(1);
    },
  );
}
