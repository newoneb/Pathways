// Ingests Census PSEO flows and earnings for every school in the database that has an OPEID.
//   CENSUS_API_KEY=... npm run ingest:pseo
// Optional: PSEO_EXTRA="&DEGREE_LEVEL=05" to narrow the query, PSEO_GEO="us:1" for the geography clause.
// Coverage is partial (partner institutions only); schools without PSEO data are skipped quietly.
import { eq, isNotNull } from "drizzle-orm";
import * as t from "../db/schema";
import { PSEO_EARNINGS_URL, PSEO_EARNING_VARS, PSEO_FLOWS_URL, PSEO_FLOW_VARS, censusRowsToObjects, pseoEarningRows, pseoFlowRows } from "../lib/census";
import { getDb } from "../lib/db";

async function fetchCensus(base: string, vars: string[], opeid: string, key: string): Promise<Record<string, string | null>[]> {
  const geo = process.env.PSEO_GEO ?? "us:1";
  const url = `${base}?get=${vars.join(",")}&for=${encodeURIComponent(geo)}&INSTITUTION=${opeid}${process.env.PSEO_EXTRA ?? ""}&key=${key}`;
  const res = await fetch(url, { signal: AbortSignal.timeout(30_000) });
  if (res.status === 204) return []; // no data for this institution
  if (!res.ok) throw new Error(`Census API ${res.status} for ${opeid}: ${(await res.text()).slice(0, 200)}`);
  return censusRowsToObjects(await res.json());
}

async function main() {
  const key = process.env.CENSUS_API_KEY;
  if (!key) throw new Error("Set CENSUS_API_KEY (free at https://api.census.gov/data/key_signup.html)");
  const db = await getDb();
  const schools = await db.select({ opeid: t.schools.opeid, name: t.schools.name }).from(t.schools).where(isNotNull(t.schools.opeid));
  let flows = 0;
  let earnings = 0;
  for (const s of schools) {
    try {
      const f = pseoFlowRows(await fetchCensus(PSEO_FLOWS_URL, PSEO_FLOW_VARS, s.opeid!, key));
      const e = pseoEarningRows(await fetchCensus(PSEO_EARNINGS_URL, PSEO_EARNING_VARS, s.opeid!, key));
      await db.transaction(async (tx) => {
        await tx.delete(t.censusPseoFlows).where(eq(t.censusPseoFlows.opeid, s.opeid!));
        await tx.delete(t.censusPseoEarnings).where(eq(t.censusPseoEarnings.opeid, s.opeid!));
        for (let i = 0; i < f.length; i += 500) await tx.insert(t.censusPseoFlows).values(f.slice(i, i + 500));
        for (let i = 0; i < e.length; i += 500) await tx.insert(t.censusPseoEarnings).values(e.slice(i, i + 500));
      });
      flows += f.length;
      earnings += e.length;
      if (f.length) console.log(`${s.name}: ${f.length} flow rows, ${e.length} earnings rows`);
    } catch (err) {
      console.warn(`${s.name}: ${(err as Error).message}`);
    }
  }
  console.log(`PSEO done: ${flows} flow rows, ${earnings} earnings rows`);
}

main().then(
  () => process.exit(0),
  (err) => {
    console.error(err);
    process.exit(1);
  },
);
