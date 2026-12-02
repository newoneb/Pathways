// Drizzle schema: the source of truth for the database (spec §13, ARCHITECTURE.md §3).
// TS names are camelCase; SQL names are snake_case. Every enum and table is exported because
// the test harness builds a fresh database from this module's exports.
import { sql } from "drizzle-orm";
import { boolean, index, integer, jsonb, pgEnum, pgTable, primaryKey, real, serial, text, timestamp, unique, uuid } from "drizzle-orm/pg-core";

const ts = (name: string) => timestamp(name, { withTimezone: true });
const emptyTextArray = sql`'{}'::text[]`;

// ---------- Enums ----------
export const orgType = pgEnum("org_type", ["bank", "consulting", "pe", "hf", "vc", "corp", "startup", "gov", "nonprofit", "school", "other"]);
export const emailType = pgEnum("email_type", ["edu", "work", "personal"]);
export const gpaBand = pgEnum("gpa_band", ["<3.0", "3.0-3.39", "3.4-3.69", "3.7-3.89", "3.9+"]); // ASCII, D-011
export const degreeLevel = pgEnum("degree_level", ["associate", "bachelors", "masters", "professional", "doctoral"]);
export const stageReached = pgEnum("stage_reached", ["applied", "interviewed", "final_round", "offer"]);
export const attemptOutcome = pgEnum("attempt_outcome", ["offer_accepted", "offer_declined", "no_offer", "withdrew"]);

// ---------- Taxonomy (curated, seeded) ----------
export const schools = pgTable(
  "schools",
  {
    id: serial("id").primaryKey(),
    name: text("name").notNull(),
    slug: text("slug").notNull().unique(),
    opeid: text("opeid").unique(), // federal school id, joins Census PSEO
    unitid: text("unitid").unique(), // IPEDS institution id (U.S. schools)
    country: text("country").notNull().default("US"), // ISO 3166-1 alpha-2
    state: text("state"),
    city: text("city"),
    website: text("website"),
    domains: text("domains").array().notNull().default(emptyTextArray), // web domains, for matching across sources
    source: text("source").notNull().default("curated"), // curated | world-universities | ipeds
    tierCluster: integer("tier_cluster"), // similarity bucket, never shown as a ranking
  },
  (t) => [index("schools_name_trgm").using("gin", t.name.op("gin_trgm_ops"))],
);

export const orgs = pgTable(
  "orgs",
  {
    id: serial("id").primaryKey(),
    name: text("name").notNull().unique(),
    slug: text("slug").notNull().unique(),
    aliases: text("aliases").array().notNull().default(emptyTextArray),
    type: orgType("type").notNull(),
    naics2: text("naics2"),
    // Where the entry came from: curated (hand-picked, ranked first) or an official list (sec, fdic).
    source: text("source").notNull().default("curated"),
    externalId: text("external_id").unique(), // e.g. sec:320193, fdic:628
    ticker: text("ticker"),
    country: text("country"),
    state: text("state"),
    city: text("city"),
    website: text("website"),
  },
  (t) => [index("orgs_name_trgm").using("gin", t.name.op("gin_trgm_ops"))],
);

export const orgGroups = pgTable(
  "org_groups",
  {
    id: serial("id").primaryKey(),
    orgId: integer("org_id").notNull().references(() => orgs.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    slug: text("slug").notNull(),
  },
  (t) => [unique().on(t.orgId, t.name), unique().on(t.orgId, t.slug)],
);

export const roles = pgTable("roles", {
  id: serial("id").primaryKey(),
  name: text("name").notNull().unique(),
  slug: text("slug").notNull().unique(),
  family: text("family").notNull(), // lowercase role family, e.g. "private equity associate"
  socCode: text("soc_code"),
  seniorityLevel: integer("seniority_level").notNull().default(0), // 0-5
});

export const cities = pgTable("cities", {
  id: serial("id").primaryKey(),
  name: text("name").notNull(),
  cbsaCode: text("cbsa_code"),
});

export const tracks = pgTable("tracks", {
  id: serial("id").primaryKey(),
  name: text("name").notNull().unique(), // what people aim for, e.g. "Investment Banking"
  slug: text("slug").notNull().unique(),
  targetFamily: text("target_family"), // the role family "becoming" this track means, for /how-to-become
});

// ---------- Users and submissions (all cascade from users: spec §14.6) ----------
export const users = pgTable("users", {
  id: uuid("id").primaryKey().defaultRandom(),
  email: text("email").notNull().unique(),
  emailType: emailType("email_type").notNull(),
  verifiedAt: ts("verified_at"),
  createdAt: ts("created_at").notNull().defaultNow(),
  isAdmin: boolean("is_admin").notNull().default(false),
  attested13PlusAt: ts("attested_13_plus_at"), // §14.7: accounts need 13+
  attestedAdultOrEnrolledAt: ts("attested_adult_or_enrolled_at"), // §14.7: submissions need 18+ or enrolled
  proUntil: ts("pro_until"), // give-to-get unlock (F1: 30 days after a submission)
});

export const emailTokens = pgTable("email_tokens", {
  id: serial("id").primaryKey(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  tokenHash: text("token_hash").notNull().unique(), // SHA-256 of the magic-link token; the token itself is never stored
  // Set when the token verifies one specific submission (D-014): verification weight is per submission,
  // so someone typing another person's verified email can't inherit that person's weight.
  profileId: integer("profile_id").references(() => profiles.id, { onDelete: "cascade" }),
  expiresAt: ts("expires_at").notNull(),
  usedAt: ts("used_at"),
});

export const profiles = pgTable("profiles", {
  id: serial("id").primaryKey(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  schoolId: integer("school_id").references(() => schools.id),
  gradYear: integer("grad_year").notNull(),
  degreeLevel: degreeLevel("degree_level").notNull(),
  majorCip2: text("major_cip2").notNull(),
  secondMajorCip2: text("second_major_cip2"),
  gpaBand: gpaBand("gpa_band").notNull(), // bands only, never exact GPA (§14.4)
  interests: text("interests").array().notNull().default(emptyTextArray),
  isSynthetic: boolean("is_synthetic").notNull().default(false), // Phase 3 fixtures; excluded in production
  verifiedAt: ts("verified_at"), // set when this submission's magic link is clicked (D-014)
  referral: text("referral"), // club invite attribution (F7), e.g. "school:uchicago"
  createdAt: ts("created_at").notNull().defaultNow(),
});

export const positions = pgTable("positions", {
  id: serial("id").primaryKey(),
  profileId: integer("profile_id").notNull().references(() => profiles.id, { onDelete: "cascade" }),
  orgId: integer("org_id").notNull().references(() => orgs.id),
  orgGroupId: integer("org_group_id").references(() => orgGroups.id),
  roleId: integer("role_id").notNull().references(() => roles.id),
  cityId: integer("city_id").references(() => cities.id),
  startYear: integer("start_year").notNull(), // years only, no exact dates (§14.4)
  endYear: integer("end_year"),
  compBand: text("comp_band"),
  satisfaction: integer("satisfaction"), // 1-5
  hoursBand: text("hours_band"),
  verifiedLevel: integer("verified_level").notNull().default(0), // 0-2, unused in v1 weights
});

// The moat: what people tried for and how it went.
export const attempts = pgTable(
  "attempts",
  {
    id: serial("id").primaryKey(),
    profileId: integer("profile_id").notNull().references(() => profiles.id, { onDelete: "cascade" }),
    trackId: integer("track_id").notNull().references(() => tracks.id),
    cycleYear: integer("cycle_year").notNull(),
    stageReached: stageReached("stage_reached").notNull(),
    outcome: attemptOutcome("outcome").notNull(),
    nextPositionId: integer("next_position_id").references(() => positions.id, { onDelete: "set null" }),
  },
  (t) => [unique().on(t.profileId, t.trackId, t.cycleYear)],
);

// ---------- Operations ----------
export const moderationFlags = pgTable("moderation_flags", {
  id: serial("id").primaryKey(),
  targetType: text("target_type").notNull(),
  targetId: text("target_id").notNull(),
  reason: text("reason").notNull(),
  status: text("status").notNull().default("open"),
  createdAt: ts("created_at").notNull().defaultNow(),
});

export const normalizationQueue = pgTable("normalization_queue", {
  id: serial("id").primaryKey(),
  kind: text("kind").notNull(), // org | group | role
  rawText: text("raw_text").notNull(),
  positionId: integer("position_id").references(() => positions.id, { onDelete: "cascade" }),
  candidates: jsonb("candidates").$type<{ id: number; label: string; score: number }[]>(),
  suggestionId: integer("suggestion_id"),
  confidence: real("confidence"), // < 0.8 lands here for admin review (§15)
  status: text("status").notNull().default("pending"),
  createdAt: ts("created_at").notNull().defaultNow(),
});

export const rateLimits = pgTable(
  "rate_limits",
  {
    key: text("key").notNull(),
    windowStart: ts("window_start").notNull(),
    count: integer("count").notNull().default(0),
  },
  (t) => [primaryKey({ columns: [t.key, t.windowStart] })],
);

// ---------- Public data (ingested, Census) ----------
export const censusPseoFlows = pgTable("census_pseo_flows", {
  id: serial("id").primaryKey(),
  opeid: text("opeid").notNull(),
  degreeLevel: text("degree_level").notNull(),
  cipCode: text("cip_code").notNull(),
  gradCohort: text("grad_cohort").notNull(),
  naics2: text("naics2"),
  censusDivision: text("census_division"),
  y1GradsEmp: integer("y1_grads_emp"),
  y5GradsEmp: integer("y5_grads_emp"),
  y10GradsEmp: integer("y10_grads_emp"),
});

export const censusPseoEarnings = pgTable("census_pseo_earnings", {
  id: serial("id").primaryKey(),
  opeid: text("opeid").notNull(),
  degreeLevel: text("degree_level").notNull(),
  cipCode: text("cip_code").notNull(),
  gradCohort: text("grad_cohort").notNull(),
  y1P25: integer("y1_p25"),
  y1P50: integer("y1_p50"),
  y1P75: integer("y1_p75"),
  y5P50: integer("y5_p50"),
  y10P50: integer("y10_p50"),
});

export const censusJ2jFlows = pgTable("census_j2j_flows", {
  id: serial("id").primaryKey(),
  originNaics2: text("origin_naics2").notNull(),
  destNaics2: text("dest_naics2").notNull(),
  originCbsa: text("origin_cbsa"),
  destCbsa: text("dest_cbsa"),
  yearQuarter: text("year_quarter").notNull(),
  flows: integer("flows").notNull(),
});

// ---------- Derived (written only by scripts/recompute.ts) ----------
// Node key: `family|org_type|org_id|group_id`, with "-" for null (ARCHITECTURE.md §3).
export const transitionsAgg = pgTable(
  "transitions_agg",
  {
    fromNode: text("from_node").notNull(),
    toNode: text("to_node").notNull(),
    n: integer("n").notNull(),
    medianYears: real("median_years"),
    nVerified: integer("n_verified").notNull(),
  },
  (t) => [primaryKey({ columns: [t.fromNode, t.toNode] })],
);

// Grouping sets: null in a dimension column means "all".
export const trackOutcomesAgg = pgTable("track_outcomes_agg", {
  id: serial("id").primaryKey(),
  trackId: integer("track_id").notNull(),
  outcome: attemptOutcome("outcome").notNull(),
  nextNode: text("next_node"),
  schoolTier: integer("school_tier"),
  gpaBand: gpaBand("gpa_band"),
  majorCip2: text("major_cip2"),
  n: integer("n").notNull(),
  nVerified: integer("n_verified").notNull().default(0),
});

// Observed full paths, up to 4 hops (C4).
export const pathCountsAgg = pgTable("path_counts_agg", {
  path: text("path").primaryKey(),
  hops: integer("hops").notNull(),
  n: integer("n").notNull(),
  nVerified: integer("n_verified").notNull(),
  medianYears: real("median_years"),
});

// Per-node stats for any level: people count, optionality (§17.3), medians shown beside it.
export const nodeStatsAgg = pgTable("node_stats_agg", {
  node: text("node").primaryKey(),
  level: text("level").notNull(), // role | org | group | type
  n: integer("n").notNull(),
  nVerified: integer("n_verified").notNull(),
  nOut: integer("n_out").notNull().default(0), // verified profiles with a next position recorded
  entropy: real("entropy"),
  optionality: real("optionality"), // 0-100, normalized within level over nodes with n_out >= 20
  medianYears: real("median_years"), // years before moving on
  medianSatisfaction: real("median_satisfaction"),
  medianCompBand: text("median_comp_band"),
  medianHoursBand: text("median_hours_band"),
});

// School dashboards (F7).
export const schoolStatsAgg = pgTable("school_stats_agg", {
  schoolId: integer("school_id").primaryKey(),
  n: integer("n").notNull(),
  nVerified: integer("n_verified").notNull(),
  rank: integer("rank"), // national rank by verified coverage
});

export const schoolTrackAgg = pgTable(
  "school_track_agg",
  {
    schoolId: integer("school_id").notNull(),
    trackId: integer("track_id").notNull(),
    n: integer("n").notNull(),
    nVerified: integer("n_verified").notNull(),
  },
  (t) => [primaryKey({ columns: [t.schoolId, t.trackId] })],
);

// Bulk reference data loads (world universities, SEC, FDIC, IPEDS): one row per source.
export const dataImports = pgTable("data_imports", {
  source: text("source").primaryKey(),
  version: text("version").notNull(),
  rows: integer("rows").notNull().default(0),
  status: text("status").notNull(), // ok | failed | skipped
  message: text("message"),
  importedAt: ts("imported_at").notNull().defaultNow(),
});

export const recomputeRuns = pgTable("recompute_runs", {
  id: serial("id").primaryKey(),
  startedAt: ts("started_at").notNull(),
  finishedAt: ts("finished_at"),
  stats: jsonb("stats").$type<Record<string, number>>(),
});

// Funnel metrics (F8) without personal data: one counter per day and event name.
export const dailyEvents = pgTable(
  "daily_events",
  {
    day: text("day").notNull(), // YYYY-MM-DD
    name: text("name").notNull(),
    count: integer("count").notNull().default(0),
  },
  (t) => [primaryKey({ columns: [t.day, t.name] })],
);
