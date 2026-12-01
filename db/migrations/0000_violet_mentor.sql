CREATE EXTENSION IF NOT EXISTS pg_trgm;--> statement-breakpoint
CREATE TYPE "public"."attempt_outcome" AS ENUM('offer_accepted', 'offer_declined', 'no_offer', 'withdrew');--> statement-breakpoint
CREATE TYPE "public"."degree_level" AS ENUM('associate', 'bachelors', 'masters', 'professional', 'doctoral');--> statement-breakpoint
CREATE TYPE "public"."email_type" AS ENUM('edu', 'work', 'personal');--> statement-breakpoint
CREATE TYPE "public"."gpa_band" AS ENUM('<3.0', '3.0-3.39', '3.4-3.69', '3.7-3.89', '3.9+');--> statement-breakpoint
CREATE TYPE "public"."org_type" AS ENUM('bank', 'consulting', 'pe', 'hf', 'vc', 'corp', 'startup', 'gov', 'nonprofit', 'school', 'other');--> statement-breakpoint
CREATE TYPE "public"."stage_reached" AS ENUM('applied', 'interviewed', 'final_round', 'offer');--> statement-breakpoint
CREATE TABLE "attempts" (
	"id" serial PRIMARY KEY NOT NULL,
	"profile_id" integer NOT NULL,
	"track_id" integer NOT NULL,
	"cycle_year" integer NOT NULL,
	"stage_reached" "stage_reached" NOT NULL,
	"outcome" "attempt_outcome" NOT NULL,
	"next_position_id" integer,
	CONSTRAINT "attempts_profile_id_track_id_cycle_year_unique" UNIQUE("profile_id","track_id","cycle_year")
);
--> statement-breakpoint
CREATE TABLE "census_j2j_flows" (
	"id" serial PRIMARY KEY NOT NULL,
	"origin_naics2" text NOT NULL,
	"dest_naics2" text NOT NULL,
	"origin_cbsa" text,
	"dest_cbsa" text,
	"year_quarter" text NOT NULL,
	"flows" integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE "census_pseo_earnings" (
	"id" serial PRIMARY KEY NOT NULL,
	"opeid" text NOT NULL,
	"degree_level" text NOT NULL,
	"cip_code" text NOT NULL,
	"grad_cohort" text NOT NULL,
	"y1_p25" integer,
	"y1_p50" integer,
	"y1_p75" integer,
	"y5_p50" integer,
	"y10_p50" integer
);
--> statement-breakpoint
CREATE TABLE "census_pseo_flows" (
	"id" serial PRIMARY KEY NOT NULL,
	"opeid" text NOT NULL,
	"degree_level" text NOT NULL,
	"cip_code" text NOT NULL,
	"grad_cohort" text NOT NULL,
	"naics2" text,
	"census_division" text,
	"y1_grads_emp" integer,
	"y5_grads_emp" integer,
	"y10_grads_emp" integer
);
--> statement-breakpoint
CREATE TABLE "cities" (
	"id" serial PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"cbsa_code" text
);
--> statement-breakpoint
CREATE TABLE "daily_events" (
	"day" text NOT NULL,
	"name" text NOT NULL,
	"count" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "daily_events_day_name_pk" PRIMARY KEY("day","name")
);
--> statement-breakpoint
CREATE TABLE "email_tokens" (
	"id" serial PRIMARY KEY NOT NULL,
	"user_id" uuid NOT NULL,
	"token_hash" text NOT NULL,
	"profile_id" integer,
	"expires_at" timestamp with time zone NOT NULL,
	"used_at" timestamp with time zone,
	CONSTRAINT "email_tokens_token_hash_unique" UNIQUE("token_hash")
);
--> statement-breakpoint
CREATE TABLE "moderation_flags" (
	"id" serial PRIMARY KEY NOT NULL,
	"target_type" text NOT NULL,
	"target_id" text NOT NULL,
	"reason" text NOT NULL,
	"status" text DEFAULT 'open' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "node_stats_agg" (
	"node" text PRIMARY KEY NOT NULL,
	"level" text NOT NULL,
	"n" integer NOT NULL,
	"n_verified" integer NOT NULL,
	"n_out" integer DEFAULT 0 NOT NULL,
	"entropy" real,
	"optionality" real,
	"median_years" real,
	"median_satisfaction" real,
	"median_comp_band" text,
	"median_hours_band" text
);
--> statement-breakpoint
CREATE TABLE "normalization_queue" (
	"id" serial PRIMARY KEY NOT NULL,
	"kind" text NOT NULL,
	"raw_text" text NOT NULL,
	"position_id" integer,
	"candidates" jsonb,
	"suggestion_id" integer,
	"confidence" real,
	"status" text DEFAULT 'pending' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "org_groups" (
	"id" serial PRIMARY KEY NOT NULL,
	"org_id" integer NOT NULL,
	"name" text NOT NULL,
	"slug" text NOT NULL,
	CONSTRAINT "org_groups_org_id_name_unique" UNIQUE("org_id","name"),
	CONSTRAINT "org_groups_org_id_slug_unique" UNIQUE("org_id","slug")
);
--> statement-breakpoint
CREATE TABLE "orgs" (
	"id" serial PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"slug" text NOT NULL,
	"aliases" text[] DEFAULT '{}'::text[] NOT NULL,
	"type" "org_type" NOT NULL,
	"naics2" text,
	CONSTRAINT "orgs_name_unique" UNIQUE("name"),
	CONSTRAINT "orgs_slug_unique" UNIQUE("slug")
);
--> statement-breakpoint
CREATE TABLE "path_counts_agg" (
	"path" text PRIMARY KEY NOT NULL,
	"hops" integer NOT NULL,
	"n" integer NOT NULL,
	"n_verified" integer NOT NULL,
	"median_years" real
);
--> statement-breakpoint
CREATE TABLE "positions" (
	"id" serial PRIMARY KEY NOT NULL,
	"profile_id" integer NOT NULL,
	"org_id" integer NOT NULL,
	"org_group_id" integer,
	"role_id" integer NOT NULL,
	"city_id" integer,
	"start_year" integer NOT NULL,
	"end_year" integer,
	"comp_band" text,
	"satisfaction" integer,
	"hours_band" text,
	"verified_level" integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE TABLE "profiles" (
	"id" serial PRIMARY KEY NOT NULL,
	"user_id" uuid NOT NULL,
	"school_id" integer,
	"grad_year" integer NOT NULL,
	"degree_level" "degree_level" NOT NULL,
	"major_cip2" text NOT NULL,
	"second_major_cip2" text,
	"gpa_band" "gpa_band" NOT NULL,
	"interests" text[] DEFAULT '{}'::text[] NOT NULL,
	"is_synthetic" boolean DEFAULT false NOT NULL,
	"verified_at" timestamp with time zone,
	"referral" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "rate_limits" (
	"key" text NOT NULL,
	"window_start" timestamp with time zone NOT NULL,
	"count" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "rate_limits_key_window_start_pk" PRIMARY KEY("key","window_start")
);
--> statement-breakpoint
CREATE TABLE "recompute_runs" (
	"id" serial PRIMARY KEY NOT NULL,
	"started_at" timestamp with time zone NOT NULL,
	"finished_at" timestamp with time zone,
	"stats" jsonb
);
--> statement-breakpoint
CREATE TABLE "roles" (
	"id" serial PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"slug" text NOT NULL,
	"family" text NOT NULL,
	"soc_code" text,
	"seniority_level" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "roles_name_unique" UNIQUE("name"),
	CONSTRAINT "roles_slug_unique" UNIQUE("slug")
);
--> statement-breakpoint
CREATE TABLE "school_stats_agg" (
	"school_id" integer PRIMARY KEY NOT NULL,
	"n" integer NOT NULL,
	"n_verified" integer NOT NULL,
	"rank" integer
);
--> statement-breakpoint
CREATE TABLE "school_track_agg" (
	"school_id" integer NOT NULL,
	"track_id" integer NOT NULL,
	"n" integer NOT NULL,
	"n_verified" integer NOT NULL,
	CONSTRAINT "school_track_agg_school_id_track_id_pk" PRIMARY KEY("school_id","track_id")
);
--> statement-breakpoint
CREATE TABLE "schools" (
	"id" serial PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"slug" text NOT NULL,
	"opeid" text,
	"state" text,
	"tier_cluster" integer,
	CONSTRAINT "schools_slug_unique" UNIQUE("slug"),
	CONSTRAINT "schools_opeid_unique" UNIQUE("opeid")
);
--> statement-breakpoint
CREATE TABLE "track_outcomes_agg" (
	"id" serial PRIMARY KEY NOT NULL,
	"track_id" integer NOT NULL,
	"outcome" "attempt_outcome" NOT NULL,
	"next_node" text,
	"school_tier" integer,
	"gpa_band" "gpa_band",
	"major_cip2" text,
	"n" integer NOT NULL,
	"n_verified" integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE TABLE "tracks" (
	"id" serial PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"slug" text NOT NULL,
	"target_family" text,
	CONSTRAINT "tracks_name_unique" UNIQUE("name"),
	CONSTRAINT "tracks_slug_unique" UNIQUE("slug")
);
--> statement-breakpoint
CREATE TABLE "transitions_agg" (
	"from_node" text NOT NULL,
	"to_node" text NOT NULL,
	"n" integer NOT NULL,
	"median_years" real,
	"n_verified" integer NOT NULL,
	CONSTRAINT "transitions_agg_from_node_to_node_pk" PRIMARY KEY("from_node","to_node")
);
--> statement-breakpoint
CREATE TABLE "users" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"email" text NOT NULL,
	"email_type" "email_type" NOT NULL,
	"verified_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"is_admin" boolean DEFAULT false NOT NULL,
	"attested_13_plus_at" timestamp with time zone,
	"attested_adult_or_enrolled_at" timestamp with time zone,
	"pro_until" timestamp with time zone,
	CONSTRAINT "users_email_unique" UNIQUE("email")
);
--> statement-breakpoint
ALTER TABLE "attempts" ADD CONSTRAINT "attempts_profile_id_profiles_id_fk" FOREIGN KEY ("profile_id") REFERENCES "public"."profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "attempts" ADD CONSTRAINT "attempts_track_id_tracks_id_fk" FOREIGN KEY ("track_id") REFERENCES "public"."tracks"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "attempts" ADD CONSTRAINT "attempts_next_position_id_positions_id_fk" FOREIGN KEY ("next_position_id") REFERENCES "public"."positions"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "email_tokens" ADD CONSTRAINT "email_tokens_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "email_tokens" ADD CONSTRAINT "email_tokens_profile_id_profiles_id_fk" FOREIGN KEY ("profile_id") REFERENCES "public"."profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "normalization_queue" ADD CONSTRAINT "normalization_queue_position_id_positions_id_fk" FOREIGN KEY ("position_id") REFERENCES "public"."positions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "org_groups" ADD CONSTRAINT "org_groups_org_id_orgs_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."orgs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "positions" ADD CONSTRAINT "positions_profile_id_profiles_id_fk" FOREIGN KEY ("profile_id") REFERENCES "public"."profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "positions" ADD CONSTRAINT "positions_org_id_orgs_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."orgs"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "positions" ADD CONSTRAINT "positions_org_group_id_org_groups_id_fk" FOREIGN KEY ("org_group_id") REFERENCES "public"."org_groups"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "positions" ADD CONSTRAINT "positions_role_id_roles_id_fk" FOREIGN KEY ("role_id") REFERENCES "public"."roles"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "positions" ADD CONSTRAINT "positions_city_id_cities_id_fk" FOREIGN KEY ("city_id") REFERENCES "public"."cities"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "profiles" ADD CONSTRAINT "profiles_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "profiles" ADD CONSTRAINT "profiles_school_id_schools_id_fk" FOREIGN KEY ("school_id") REFERENCES "public"."schools"("id") ON DELETE no action ON UPDATE no action;