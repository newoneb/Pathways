// Contract for T106: db/schema.ts part 2, public and derived tables. Workers must not edit this file.
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { freshDb, type TestDb } from "../helpers/db";

let t: TestDb;
beforeEach(async () => {
  t = await freshDb();
});
afterEach(async () => {
  await t.client.close();
});

const q = async <T>(sql: string, params: unknown[] = []) => (await t.client.query<T>(sql, params)).rows;
const columns = async (table: string) =>
  (await q<{ column_name: string }>("select column_name from information_schema.columns where table_name = $1", [table])).map(
    (r) => r.column_name,
  );

describe("schema part 2", () => {
  it("creates the census and derived tables", async () => {
    const names = (await q<{ table_name: string }>("select table_name from information_schema.tables where table_schema = 'public'")).map(
      (r) => r.table_name,
    );
    for (const n of [
      "census_pseo_flows", "census_pseo_earnings", "census_j2j_flows",
      "transitions_agg", "track_outcomes_agg", "path_counts_agg",
    ]) {
      expect(names).toContain(n);
    }
  });

  it("has the spec's census columns", async () => {
    expect(await columns("census_pseo_flows")).toEqual(
      expect.arrayContaining(["opeid", "degree_level", "cip_code", "grad_cohort", "naics2", "census_division", "y1_grads_emp", "y5_grads_emp", "y10_grads_emp"]),
    );
    expect(await columns("census_pseo_earnings")).toEqual(
      expect.arrayContaining(["opeid", "degree_level", "cip_code", "grad_cohort", "y1_p25", "y1_p50", "y1_p75", "y5_p50", "y10_p50"]),
    );
    expect(await columns("census_j2j_flows")).toEqual(
      expect.arrayContaining(["origin_naics2", "dest_naics2", "origin_cbsa", "dest_cbsa", "year_quarter", "flows"]),
    );
  });

  it("keys transitions by (from_node, to_node)", async () => {
    await q("insert into transitions_agg (from_node, to_node, n, n_verified) values ('a', 'b', 5, 5)");
    await expect(q("insert into transitions_agg (from_node, to_node, n, n_verified) values ('a', 'b', 6, 6)")).rejects.toThrow();
  });

  it("stores track outcomes with null meaning 'all' in each dimension", async () => {
    await q("insert into track_outcomes_agg (track_id, outcome, n) values (1, 'no_offer', 7)");
    const [row] = await q<{ school_tier: number | null; gpa_band: string | null }>("select school_tier, gpa_band from track_outcomes_agg");
    expect(row).toEqual({ school_tier: null, gpa_band: null });
    await expect(q("insert into track_outcomes_agg (track_id, outcome, n) values (1, 'ghosted', 7)")).rejects.toThrow();
  });

  it("stores observed path counts (C4)", async () => {
    expect(await columns("path_counts_agg")).toEqual(expect.arrayContaining(["path", "hops", "n", "n_verified", "median_years"]));
  });
});
