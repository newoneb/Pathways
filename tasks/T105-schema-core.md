id: T105
title: db/schema.ts part 1 (enums, taxonomy, users, submissions, operations)
files: db/schema.ts
read: tests/db/schema.core.test.ts tests/helpers/db.ts
test: node_modules/.bin/vitest run tests/db/schema.core.test.ts
---
# T105: create db/schema.ts with Drizzle ORM (pg-core)

The test builds a fresh Postgres from every export of this file, so **export every enum and every table**. The TS property names are camelCase and the SQL column names are snake_case, exactly as listed. Tables are listed as `tsName = "sql_name"`.

## Style to follow
```ts
import { sql } from "drizzle-orm";
import { boolean, integer, pgEnum, pgTable, primaryKey, real, serial, text, timestamp, unique, uuid } from "drizzle-orm/pg-core";

const ts = (name: string) => timestamp(name, { withTimezone: true });

export const orgType = pgEnum("org_type", ["bank", "consulting"]);    // list all values from below
export const orgs = pgTable("orgs", {
  id: serial("id").primaryKey(),
  aliases: text("aliases").array().notNull().default(sql`'{}'::text[]`),
  type: orgType("type").notNull(),
});
export const orgGroups = pgTable("org_groups", {
  orgId: integer("org_id").notNull().references(() => orgs.id, { onDelete: "cascade" }),
}, (t) => [unique().on(t.orgId, t.name)]);
// composite primary key: (t) => [primaryKey({ columns: [t.key, t.windowStart] })]
```

## Enums (TS name, SQL name, values)
- orgType "org_type": bank, consulting, pe, hf, vc, corp, startup, gov, nonprofit, school, other
- emailType "email_type": edu, work, personal
- gpaBand "gpa_band": "<3.0", "3.0-3.39", "3.4-3.69", "3.7-3.89", "3.9+"
- degreeLevel "degree_level": associate, bachelors, masters, professional, doctoral
- stageReached "stage_reached": applied, interviewed, final_round, offer
- attemptOutcome "attempt_outcome": offer_accepted, offer_declined, no_offer, withdrew

## Tables
"nn" means notNull. "→ x.id cascade" means a reference with `onDelete: "cascade"`.
- schools = "schools": id serial pk; name text nn; opeid text unique; state text; tierCluster "tier_cluster" integer
- orgs = "orgs": id serial pk; name text nn unique; aliases text[] nn default '{}'; type orgType nn; naics2 text
- orgGroups = "org_groups": id serial pk; orgId "org_id" integer nn → orgs.id cascade; name text nn; unique(orgId, name)
- roles = "roles": id serial pk; name text nn unique; family text nn; socCode "soc_code" text; seniorityLevel "seniority_level" integer nn default 0
- cities = "cities": id serial pk; name text nn; cbsaCode "cbsa_code" text
- tracks = "tracks": id serial pk; name text nn unique; slug text nn unique
- users = "users": id uuid pk defaultRandom(); email text nn unique; emailType "email_type" emailType nn; verifiedAt "verified_at" ts; createdAt "created_at" ts nn defaultNow(); isAdmin "is_admin" boolean nn default false; attested13PlusAt "attested_13_plus_at" ts; attestedAdultOrEnrolledAt "attested_adult_or_enrolled_at" ts
- emailTokens = "email_tokens": id serial pk; userId "user_id" uuid nn → users.id cascade; tokenHash "token_hash" text nn unique; expiresAt "expires_at" ts nn; usedAt "used_at" ts
- profiles = "profiles": id serial pk; userId "user_id" uuid nn → users.id cascade; schoolId "school_id" integer → schools.id; gradYear "grad_year" integer nn; degreeLevel "degree_level" degreeLevel nn; majorCip2 "major_cip2" text nn; secondMajorCip2 "second_major_cip2" text; gpaBand "gpa_band" gpaBand nn; interests text[] nn default '{}'; isSynthetic "is_synthetic" boolean nn default false; createdAt "created_at" ts nn defaultNow()
- positions = "positions": id serial pk; profileId "profile_id" integer nn → profiles.id cascade; orgId "org_id" integer nn → orgs.id; orgGroupId "org_group_id" integer → orgGroups.id; roleId "role_id" integer nn → roles.id; cityId "city_id" integer → cities.id; startYear "start_year" integer nn; endYear "end_year" integer; compBand "comp_band" text; satisfaction integer; hoursBand "hours_band" text; verifiedLevel "verified_level" integer nn default 0
- attempts = "attempts": id serial pk; profileId "profile_id" integer nn → profiles.id cascade; trackId "track_id" integer nn → tracks.id; cycleYear "cycle_year" integer nn; stageReached "stage_reached" stageReached nn; outcome attemptOutcome nn; nextPositionId "next_position_id" integer → positions.id with onDelete "set null"; unique(profileId, trackId, cycleYear)
- moderationFlags = "moderation_flags": id serial pk; targetType "target_type" text nn; targetId "target_id" text nn; reason text nn; status text nn default "open"; createdAt "created_at" ts nn defaultNow()
- normalizationQueue = "normalization_queue": id serial pk; kind text nn; rawText "raw_text" text nn; suggestionId "suggestion_id" integer; confidence real; status text nn default "pending"; createdAt "created_at" ts nn defaultNow()
- rateLimits = "rate_limits": key text nn; windowStart "window_start" ts nn; count integer nn default 0; primary key (key, windowStart)

## Constraints
Only import from "drizzle-orm" and "drizzle-orm/pg-core". Part 2 tables come in a later task, so don't add them.
