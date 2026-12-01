id: T106
title: db/schema.ts part 2 (census and derived tables)
files: db/schema.ts
read: tests/db/schema.data.test.ts tests/db/schema.core.test.ts tests/helpers/db.ts
test: node_modules/.bin/vitest run tests/db/schema.data.test.ts tests/db/schema.core.test.ts
---
# T106: append the public-data and derived tables to db/schema.ts

Keep everything already in `db/schema.ts` unchanged. Append these exports in the same style: camelCase TS names, snake_case SQL names, `ts(...)` for timestamps. "nn" means notNull.

## Census data (spec §15), ingested later
- censusPseoFlows = "census_pseo_flows": id serial pk; opeid text nn; degreeLevel "degree_level" text nn; cipCode "cip_code" text nn; gradCohort "grad_cohort" text nn; naics2 text; censusDivision "census_division" text; y1GradsEmp "y1_grads_emp" integer; y5GradsEmp "y5_grads_emp" integer; y10GradsEmp "y10_grads_emp" integer
- censusPseoEarnings = "census_pseo_earnings": id serial pk; opeid text nn; degreeLevel "degree_level" text nn; cipCode "cip_code" text nn; gradCohort "grad_cohort" text nn; y1P25 "y1_p25" integer; y1P50 "y1_p50" integer; y1P75 "y1_p75" integer; y5P50 "y5_p50" integer; y10P50 "y10_p50" integer
- censusJ2jFlows = "census_j2j_flows": id serial pk; originNaics2 "origin_naics2" text nn; destNaics2 "dest_naics2" text nn; originCbsa "origin_cbsa" text; destCbsa "dest_cbsa" text; yearQuarter "year_quarter" text nn; flows integer nn

## Derived tables (written only by the recompute job)
- transitionsAgg = "transitions_agg": fromNode "from_node" text nn; toNode "to_node" text nn; n integer nn; medianYears "median_years" real; nVerified "n_verified" integer nn; primary key (fromNode, toNode)
- trackOutcomesAgg = "track_outcomes_agg": id serial pk; trackId "track_id" integer nn; outcome attemptOutcome nn; nextNode "next_node" text; schoolTier "school_tier" integer; gpaBand "gpa_band" gpaBand; majorCip2 "major_cip2" text; n integer nn. All three dimension columns are nullable, and null means "all".
- pathCountsAgg = "path_counts_agg": path text pk; hops integer nn; n integer nn; nVerified "n_verified" integer nn; medianYears "median_years" real

## Constraints
Reuse the existing `attemptOutcome` and `gpaBand` enums. No new imports beyond what drizzle-orm/pg-core provides.
