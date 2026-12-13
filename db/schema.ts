// Drizzle schema: the source of truth for the database (spec §13, ARCHITECTURE.md §3).
// TS names are camelCase; SQL names are snake_case. Every enum and table is exported because
// the test harness builds a fresh database from this module's exports.
import { sql } from "drizzle-orm";
import { boolean, date, index, integer, jsonb, pgEnum, pgTable, primaryKey, real, serial, text, timestamp, unique, uniqueIndex, uuid } from "drizzle-orm/pg-core";

const ts = (name: string) => timestamp(name, { withTimezone: true });
const emptyTextArray = sql`'{}'::text[]`;
const emptyIntArray = sql`'{}'::integer[]`;

// ---------- Enums ----------
// New values are only ever appended (Postgres can't reorder or drop enum values); forms use ORG_TYPES' order.
export const orgType = pgEnum("org_type", [
  "bank", "consulting", "pe", "hf", "vc", "corp", "startup", "gov", "nonprofit", "school", "other",
  "asset_mgmt", "insurance", "real_estate", "econ", "accounting", "law", "health", "pharma", "tech", "media", "engineering", "energy",
]);
export const emailType = pgEnum("email_type", ["edu", "work", "personal"]);
export const gpaBand = pgEnum("gpa_band", ["<3.0", "3.0-3.39", "3.4-3.69", "3.7-3.89", "3.9+"]); // ASCII, D-011
export const degreeLevel = pgEnum("degree_level", ["associate", "bachelors", "masters", "professional", "doctoral"]);
export const stageReached = pgEnum("stage_reached", ["applied", "interviewed", "final_round", "offer"]);
export const attemptOutcome = pgEnum("attempt_outcome", ["offer_accepted", "offer_declined", "no_offer", "withdrew"]);
// Career Decision Graph (D-040).
export const provenance = pgEnum("provenance", ["self_reported", "founder_entered", "evidence_verified"]);
export const appStage = pgEnum("app_stage", ["interested", "networking", "applied", "online_test", "first_round", "final_round", "offer", "accepted", "declined", "rejected", "withdrawn"]);
export const offerDecision = pgEnum("offer_decision", ["accepted", "declined", "pending", "reneged"]);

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
  remindersOptIn: boolean("reminders_opt_in").notNull().default(false), // periodic "update your outcome" emails, opt-in only
  lastRemindedAt: ts("last_reminded_at"),
  inviteCode: text("invite_code").unique(), // personal invite link (growth); never reveals who invited whom publicly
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
  // The 6-digit code in the same email (D-073), for signing in on the browser that asked for it. HMAC only, never the code.
  codeHash: text("code_hash"),
  codeAttempts: integer("code_attempts").notNull().default(0),
});

export const profiles = pgTable("profiles", {
  id: serial("id").primaryKey(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  schoolId: integer("school_id").references(() => schools.id),
  gradYear: integer("grad_year").notNull(),
  degreeLevel: degreeLevel("degree_level").notNull(),
  majorCip2: text("major_cip2").notNull(),
  secondMajorCip2: text("second_major_cip2"),
  // Bands only, never exact GPA (§14.4). Null only for records an admin entered without knowing the GPA (D-052);
  // self-submissions always have one. Null never matches a GPA filter and never counts in GPA breakdowns.
  gpaBand: gpaBand("gpa_band"),
  interests: text("interests").array().notNull().default(emptyTextArray),
  isSynthetic: boolean("is_synthetic").notNull().default(false), // Phase 3 fixtures; excluded in production
  verifiedAt: ts("verified_at"), // set when this submission's magic link is clicked (D-014)
  referral: text("referral"), // club invite attribution (F7), e.g. "school:uchicago"
  via: text("via"), // first tagged link that brought this person (D-072), e.g. "qr", "club"; admin counts only
  createdAt: ts("created_at").notNull().defaultNow(),
  // Provenance (D-040): who entered it and how sure we are. Founder-entered rows always have a consent record.
  source: text("source").notNull().default("self"), // self | founder | csv
  provenance: provenance("provenance").notNull().default("self_reported"),
  reviewStatus: text("review_status").notNull().default("approved"), // pending | approved | rejected; only approved rows count
  enteredBy: uuid("entered_by"), // admin user id for founder-entered and imported rows
  updatedAt: ts("updated_at").notNull().defaultNow(),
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

/**
 * O*NET occupations and their lay job titles (D-067), loaded at deploy from the O*NET database
 * (CC BY 4.0, U.S. Department of Labor). Used to place a typed job title that no rule recognizes
 * ("Urban Planner", "Sommelier") in the right occupation instead of sending it to manual review.
 */
export const occupations = pgTable("occupations", {
  socCode: text("soc_code").primaryKey(), // O*NET-SOC code, e.g. "19-3051.00"
  title: text("title").notNull(), // e.g. "Urban and Regional Planners"
});

export const occupationTitles = pgTable(
  "occupation_titles",
  {
    id: serial("id").primaryKey(),
    titleKey: text("title_key").notNull(), // lowercase, punctuation-free: "urban planner"
    title: text("title").notNull(),
    socCode: text("soc_code")
      .notNull()
      .references(() => occupations.socCode, { onDelete: "cascade" }),
  },
  (t) => [index("occupation_titles_key").on(t.titleKey)],
);

// Bulk reference data loads (world universities, SEC, FDIC, IPEDS, CMS, O*NET): one row per source.
export const dataImports = pgTable("data_imports", {
  source: text("source").primaryKey(),
  version: text("version").notNull(),
  rows: integer("rows").notNull().default(0),
  status: text("status").notNull(), // ok | failed | skipped
  message: text("message"),
  importedAt: ts("imported_at").notNull().defaultNow(),
});

// Site-wide switches an admin flips without a redeploy (D-074), e.g. demo_mode = "on".
export const siteSettings = pgTable("site_settings", {
  key: text("key").primaryKey(),
  value: text("value").notNull(),
  updatedAt: ts("updated_at").notNull().defaultNow(),
});

export const recomputeRuns = pgTable("recompute_runs", {
  id: serial("id").primaryKey(),
  startedAt: ts("started_at").notNull(),
  finishedAt: ts("finished_at"),
  stats: jsonb("stats").$type<Record<string, number>>(),
});

/**
 * "Did this change your plans?" answers (D-064): evidence that people change real decisions because of what they
 * read. Anonymous like the funnel counters: no user id, no IP. The optional note is admin-only, never public.
 */
export const decisionFeedback = pgTable("decision_feedback", {
  id: serial("id").primaryKey(),
  page: text("page").notNull(), // which kind of page, e.g. "twins", "report:investment-banking"
  answer: text("answer").notNull(), // changed | confirmed | no
  note: text("note"),
  createdAt: ts("created_at").notNull().defaultNow(),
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


// ---------- Career Decision Graph (D-040): intentions, recruiting events, offers, satisfaction ----------
// Private by default. Exact dates (date columns) are visible only to their owner; anything public is
// aggregated to month and year with the same k-minimums (D-041).

/** Consent records: what someone agreed to, how, and when. Founder-entered data needs one. */
export const consents = pgTable("consents", {
  id: serial("id").primaryKey(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  profileId: integer("profile_id").references(() => profiles.id, { onDelete: "cascade" }),
  kind: text("kind").notNull(), // contribute | founder_entry | reminders | wrapped_share
  method: text("method").notNull(), // web_form | founder_recorded | csv_import
  evidence: text("evidence"), // admin-only note, e.g. "agreed on a call"; never public
  grantedAt: ts("granted_at").notNull().defaultNow(),
  revokedAt: ts("revoked_at"),
});

/** What someone aimed for, and when: the "original ambition" side of ambition vs outcome. */
export const intentions = pgTable("intentions", {
  id: serial("id").primaryKey(),
  profileId: integer("profile_id").notNull().references(() => profiles.id, { onDelete: "cascade" }),
  trackId: integer("track_id").notNull().references(() => tracks.id),
  kind: text("kind").notNull().default("original"), // original (when they started) | current
  asOfYear: integer("as_of_year").notNull(),
  createdAt: ts("created_at").notNull().defaultNow(),
});

/** The recruiting tracker: one row per application, current stage, owner-only. */
export const applications = pgTable(
  "applications",
  {
    id: serial("id").primaryKey(),
    userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    orgId: integer("org_id").references(() => orgs.id),
    orgName: text("org_name").notNull(), // as typed or matched; shown only to the owner
    orgGroupId: integer("org_group_id").references(() => orgGroups.id),
    roleId: integer("role_id").references(() => roles.id),
    trackId: integer("track_id").references(() => tracks.id),
    cycleYear: integer("cycle_year").notNull(),
    stage: appStage("stage").notNull().default("applied"),
    referral: boolean("referral").notNull().default(false),
    appliedOn: date("applied_on"), // exact, owner-only
    stageOn: date("stage_on"), // when the current stage started, owner-only
    note: text("note"), // owner-only, never aggregated
    createdAt: ts("created_at").notNull().defaultNow(),
    updatedAt: ts("updated_at").notNull().defaultNow(),
  },
  (t) => [index("applications_user").on(t.userId)],
);

/** Stage history, so timelines and stage-to-stage conversion can be measured. */
export const applicationEvents = pgTable("application_events", {
  id: serial("id").primaryKey(),
  applicationId: integer("application_id").notNull().references(() => applications.id, { onDelete: "cascade" }),
  stage: appStage("stage").notNull(),
  occurredOn: date("occurred_on").notNull(),
  createdAt: ts("created_at").notNull().defaultNow(),
});

/** Networking conversations. No names of the people talked to are ever stored. */
export const conversations = pgTable("conversations", {
  id: serial("id").primaryKey(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  orgId: integer("org_id").references(() => orgs.id),
  orgName: text("org_name"),
  applicationId: integer("application_id").references(() => applications.id, { onDelete: "set null" }),
  kind: text("kind").notNull(), // coffee_chat | call | event | info_session
  occurredOn: date("occurred_on").notNull(),
  ledToReferral: boolean("led_to_referral").notNull().default(false),
  createdAt: ts("created_at").notNull().defaultNow(),
});

/** Offers received, accepted and declined, with reasons from a fixed list (no free text). */
export const offers = pgTable("offers", {
  id: serial("id").primaryKey(),
  profileId: integer("profile_id").notNull().references(() => profiles.id, { onDelete: "cascade" }),
  applicationId: integer("application_id").references(() => applications.id, { onDelete: "set null" }),
  orgId: integer("org_id").notNull().references(() => orgs.id),
  orgGroupId: integer("org_group_id").references(() => orgGroups.id),
  roleId: integer("role_id").references(() => roles.id),
  trackId: integer("track_id").references(() => tracks.id),
  cycleYear: integer("cycle_year").notNull(),
  cityId: integer("city_id").references(() => cities.id),
  compBand: text("comp_band"),
  decision: offerDecision("decision").notNull(),
  reasons: text("reasons").array().notNull().default(emptyTextArray),
  decidedMonth: text("decided_month"), // YYYY-MM
  createdAt: ts("created_at").notNull().defaultNow(),
});

/** Periodic satisfaction check-ins: the longitudinal "would you do it again" record. */
export const checkins = pgTable("checkins", {
  id: serial("id").primaryKey(),
  profileId: integer("profile_id").notNull().references(() => profiles.id, { onDelete: "cascade" }),
  positionId: integer("position_id").references(() => positions.id, { onDelete: "set null" }),
  recordedMonth: text("recorded_month").notNull(), // YYYY-MM
  chooseAgain: text("choose_again").notNull(), // yes | unsure | no
  expectations: integer("expectations"), // -2 much worse .. +2 much better than expected
  compSatisfaction: integer("comp_satisfaction"), // 1-5
  workLife: integer("work_life"), // 1-5
  growth: integer("growth"), // 1-5
  leaveIntent: text("leave_intent"), // staying | open | within_year | leaving
  altTrackId: integer("alt_track_id").references(() => tracks.id),
  createdAt: ts("created_at").notNull().defaultNow(),
});

/** Recruiting Wrapped: a frozen copy of only the numbers the owner chose to show (D-042). */
export const wrappedCards = pgTable("wrapped_cards", {
  token: text("token").primaryKey(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  cycleYear: integer("cycle_year").notNull(),
  data: jsonb("data").$type<Record<string, unknown>>().notNull(),
  createdAt: ts("created_at").notNull().defaultNow(),
  revokedAt: ts("revoked_at"),
});

/** Links a signed-in person saved (comparisons, reports). */
export const savedLinks = pgTable("saved_links", {
  id: serial("id").primaryKey(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  kind: text("kind").notNull(), // compare | twins | plan_b
  title: text("title").notNull(),
  path: text("path").notNull(),
  createdAt: ts("created_at").notNull().defaultNow(),
});

/** Cached AI suggestions (Plan B Radar). Keys hold only coarse, non-identifying inputs. */
export const aiCache = pgTable("ai_cache", {
  key: text("key").primaryKey(),
  model: text("model").notNull(),
  value: jsonb("value").$type<unknown>().notNull(),
  createdAt: ts("created_at").notNull().defaultNow(),
});

/**
 * Anonymous read model, rebuilt by recompute (D-040): one row per counted profile with no user id,
 * email or profile id. Every cohort feature reads this snapshot, so public numbers change only after
 * a recompute, never the moment someone submits (prevents before/after differencing).
 */
export const cohortFacts = pgTable("cohort_facts", {
  id: serial("id").primaryKey(),
  schoolId: integer("school_id"),
  schoolTier: integer("school_tier"),
  gradYear: integer("grad_year").notNull(),
  degreeLevel: text("degree_level").notNull(),
  majorCip2: text("major_cip2").notNull(),
  gpaBand: text("gpa_band"),
  interests: text("interests").array().notNull().default(emptyTextArray),
  verified: boolean("verified").notNull(),
  provenance: text("provenance").notNull(),
  referral: text("referral"),
  clubIds: integer("club_ids").array().notNull().default(emptyIntArray), // clubs the person joined (D-058)
  facts: jsonb("facts").$type<Record<string, unknown>>().notNull(),
});

/**
 * The same anonymous snapshot as one compressed blob (D-075): the cohort rows as Brotli-compressed JSON in
 * base64, written by recompute and read whole by loadCohort. About a fifteenth of the bytes of cohort_facts,
 * so each server instance that loads the cohort moves far less data out of the database. Text rather than
 * bytea because Postgres sends bytea as hex (twice the size) and base64 is a third larger. One row, the
 * latest run's; cohort_facts is emptied once this is written and is read only as a fallback.
 */
export const cohortSnapshots = pgTable("cohort_snapshots", {
  runId: integer("run_id").primaryKey(),
  people: integer("people").notNull(),
  data: text("data").notNull(), // base64 of Brotli-compressed JSON (lib/cohort.ts encodeCohort)
  pages: jsonb("pages").$type<{ classes: string[]; reports: string[] }>().notNull(), // sitemap page keys (lib/cohort.ts cohortPages)
  createdAt: ts("created_at").notNull().defaultNow(),
});

// ---------- Live recruiting board, alerts and clubs (D-056 to D-058) ----------

/** A firm's program for one recruiting cycle, as posted by the firm (entered by an admin). Public facts. */
export const postings = pgTable(
  "postings",
  {
    id: serial("id").primaryKey(),
    orgId: integer("org_id").notNull().references(() => orgs.id, { onDelete: "cascade" }),
    trackId: integer("track_id").references(() => tracks.id),
    cycleYear: integer("cycle_year").notNull(), // the summer the internship happens
    title: text("title").notNull(),
    url: text("url"),
    status: text("status").notNull().default("open"), // expected | open | closed
    opensOn: date("opens_on"),
    deadline: date("deadline"),
    note: text("note"),
    createdBy: uuid("created_by").references(() => users.id, { onDelete: "set null" }),
    createdAt: ts("created_at").notNull().defaultNow(),
    updatedAt: ts("updated_at").notNull().defaultNow(),
    // Found automatically (D-068): where it came from ("greenhouse:stripe:123", "list:<id>") and when it was last listed.
    externalId: text("external_id").unique(),
    lastSeenAt: ts("last_seen_at"),
  },
  (t) => [index("postings_cycle").on(t.cycleYear)],
);

/**
 * Employers' public job boards that the opening watcher reads every hour (D-068): Greenhouse, Lever, Ashby,
 * SmartRecruiters and Workable publish open jobs through documented public APIs meant for job sites.
 * Internship and early-career postings become board postings; ones that disappear are marked closed.
 */
export const jobSources = pgTable(
  "job_sources",
  {
    id: serial("id").primaryKey(),
    orgId: integer("org_id").notNull().references(() => orgs.id, { onDelete: "cascade" }),
    kind: text("kind").notNull(), // greenhouse | lever | ashby | smartrecruiters | workable
    token: text("token").notNull(), // the board's name in the API address, e.g. "stripe"
    enabled: boolean("enabled").notNull().default(true),
    found: text("found").notNull().default("admin"), // admin | discovered
    lastCheckedAt: ts("last_checked_at"),
    lastStatus: text("last_status"), // "ok: 3 early-career of 140" or the error
    createdAt: ts("created_at").notNull().defaultNow(),
  },
  (t) => [uniqueIndex("job_sources_kind_token").on(t.kind, t.token)],
);

/** When the watcher last looked for an employer's job board, so each is tried at most monthly (D-068). */
export const boardDiscovery = pgTable("board_discovery", {
  orgId: integer("org_id").primaryKey().references(() => orgs.id, { onDelete: "cascade" }),
  checkedAt: ts("checked_at").notNull().defaultNow(),
  found: boolean("found").notNull().default(false),
});

/**
 * Anonymous counts of what students tracked, rebuilt by recompute: per firm, cycle, stage and month, how many
 * distinct signed-in people reached it. No user ids. The board shows a figure only at five or more people.
 */
export const stageFacts = pgTable("stage_facts", {
  id: serial("id").primaryKey(),
  orgId: integer("org_id").notNull(),
  cycleYear: integer("cycle_year").notNull(),
  stage: text("stage").notNull(),
  month: text("month"), // YYYY-MM, or null for "any time"
  people: integer("people").notNull(),
});

/** "Email me about this firm": opens and closing deadlines, in a daily digest. */
export const alerts = pgTable(
  "alerts",
  {
    id: serial("id").primaryKey(),
    userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    orgId: integer("org_id").notNull().references(() => orgs.id, { onDelete: "cascade" }),
    createdAt: ts("created_at").notNull().defaultNow(),
    lastSentAt: ts("last_sent_at"),
  },
  (t) => [unique("alerts_user_org").on(t.userId, t.orgId)],
);

/** Student clubs: a leader shares an invite link and members' paths roll up into a placements page. */
export const clubs = pgTable("clubs", {
  id: serial("id").primaryKey(),
  name: text("name").notNull(),
  slug: text("slug").notNull().unique(),
  schoolId: integer("school_id").references(() => schools.id),
  inviteCode: text("invite_code").notNull().unique(),
  createdBy: uuid("created_by").references(() => users.id, { onDelete: "set null" }),
  createdAt: ts("created_at").notNull().defaultNow(),
});

export const clubMembers = pgTable(
  "club_members",
  {
    clubId: integer("club_id").notNull().references(() => clubs.id, { onDelete: "cascade" }),
    userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    joinedAt: ts("joined_at").notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.clubId, t.userId] })],
);
