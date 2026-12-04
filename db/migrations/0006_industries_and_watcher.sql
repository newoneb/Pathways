ALTER TYPE "public"."org_type" ADD VALUE 'asset_mgmt';--> statement-breakpoint
ALTER TYPE "public"."org_type" ADD VALUE 'insurance';--> statement-breakpoint
ALTER TYPE "public"."org_type" ADD VALUE 'real_estate';--> statement-breakpoint
ALTER TYPE "public"."org_type" ADD VALUE 'econ';--> statement-breakpoint
ALTER TYPE "public"."org_type" ADD VALUE 'accounting';--> statement-breakpoint
ALTER TYPE "public"."org_type" ADD VALUE 'law';--> statement-breakpoint
ALTER TYPE "public"."org_type" ADD VALUE 'health';--> statement-breakpoint
ALTER TYPE "public"."org_type" ADD VALUE 'pharma';--> statement-breakpoint
ALTER TYPE "public"."org_type" ADD VALUE 'tech';--> statement-breakpoint
ALTER TYPE "public"."org_type" ADD VALUE 'media';--> statement-breakpoint
ALTER TYPE "public"."org_type" ADD VALUE 'engineering';--> statement-breakpoint
ALTER TYPE "public"."org_type" ADD VALUE 'energy';--> statement-breakpoint
CREATE TABLE "board_discovery" (
	"org_id" integer PRIMARY KEY NOT NULL,
	"checked_at" timestamp with time zone DEFAULT now() NOT NULL,
	"found" boolean DEFAULT false NOT NULL
);
--> statement-breakpoint
CREATE TABLE "job_sources" (
	"id" serial PRIMARY KEY NOT NULL,
	"org_id" integer NOT NULL,
	"kind" text NOT NULL,
	"token" text NOT NULL,
	"enabled" boolean DEFAULT true NOT NULL,
	"found" text DEFAULT 'admin' NOT NULL,
	"last_checked_at" timestamp with time zone,
	"last_status" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "occupation_titles" (
	"id" serial PRIMARY KEY NOT NULL,
	"title_key" text NOT NULL,
	"title" text NOT NULL,
	"soc_code" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "occupations" (
	"soc_code" text PRIMARY KEY NOT NULL,
	"title" text NOT NULL
);
--> statement-breakpoint
ALTER TABLE "postings" ADD COLUMN "external_id" text;--> statement-breakpoint
ALTER TABLE "postings" ADD COLUMN "last_seen_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "board_discovery" ADD CONSTRAINT "board_discovery_org_id_orgs_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."orgs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "job_sources" ADD CONSTRAINT "job_sources_org_id_orgs_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."orgs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "occupation_titles" ADD CONSTRAINT "occupation_titles_soc_code_occupations_soc_code_fk" FOREIGN KEY ("soc_code") REFERENCES "public"."occupations"("soc_code") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "job_sources_kind_token" ON "job_sources" USING btree ("kind","token");--> statement-breakpoint
CREATE INDEX "occupation_titles_key" ON "occupation_titles" USING btree ("title_key");--> statement-breakpoint
ALTER TABLE "postings" ADD CONSTRAINT "postings_external_id_unique" UNIQUE("external_id");