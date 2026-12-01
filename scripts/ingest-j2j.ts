// Ingests Census Job-to-Job origin-destination flows (industry → industry) from a LEHD CSV.
//   1. Download a j2jod file from https://lehd.ces.census.gov/data/ (e.g. the national file with NAICS
//      sectors: j2jod_us_d_f_gn_ns_oslp_u.csv.gz; naming follows lehd_csv_naming in the schema docs)
//   2. npm run ingest:j2j -- path/to/file.csv.gz [--metro] [--flow=EE]
// National rows only by default; --metro also keeps metro-to-metro rows. Re-running replaces the table.
import { createReadStream } from "node:fs";
import { createInterface } from "node:readline";
import { createGunzip } from "node:zlib";
import * as t from "../db/schema";
import { j2jRow, parseCsvLine } from "../lib/census";
import { getDb } from "../lib/db";

async function main() {
  const file = process.argv[2];
  if (!file) throw new Error("usage: npm run ingest:j2j -- <j2jod csv or csv.gz> [--metro] [--flow=EE]");
  const metro = process.argv.includes("--metro");
  const flow = process.argv.find((a) => a.startsWith("--flow="))?.slice(7) ?? "EE";
  const input = file.endsWith(".gz") ? createReadStream(file).pipe(createGunzip()) : createReadStream(file);
  const db = await getDb();
  await db.delete(t.censusJ2jFlows);
  let header: string[] | null = null;
  let batch: (typeof t.censusJ2jFlows.$inferInsert)[] = [];
  let total = 0;
  for await (const line of createInterface({ input, crlfDelay: Infinity })) {
    const fields = parseCsvLine(line);
    if (!header) {
      header = fields;
      for (const need of ["industry_orig", "industry", "year", "quarter", flow]) if (!header.includes(need)) throw new Error(`Column ${need} missing from ${file}`);
      continue;
    }
    const row = j2jRow(header, fields, flow);
    if (!row || (!metro && (row.originCbsa || row.destCbsa))) continue;
    batch.push(row);
    if (batch.length >= 1000) {
      await db.insert(t.censusJ2jFlows).values(batch);
      total += batch.length;
      batch = [];
    }
  }
  if (batch.length) await db.insert(t.censusJ2jFlows).values(batch);
  console.log(`J2J done: ${total + batch.length} rows`);
}

main().then(
  () => process.exit(0),
  (err) => {
    console.error(err);
    process.exit(1);
  },
);
