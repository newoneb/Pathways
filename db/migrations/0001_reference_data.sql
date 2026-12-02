CREATE TABLE "data_imports" (
	"source" text PRIMARY KEY NOT NULL,
	"version" text NOT NULL,
	"rows" integer DEFAULT 0 NOT NULL,
	"status" text NOT NULL,
	"message" text,
	"imported_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "orgs" ADD COLUMN "source" text DEFAULT 'curated' NOT NULL;--> statement-breakpoint
ALTER TABLE "orgs" ADD COLUMN "external_id" text;--> statement-breakpoint
ALTER TABLE "orgs" ADD COLUMN "ticker" text;--> statement-breakpoint
ALTER TABLE "orgs" ADD COLUMN "country" text;--> statement-breakpoint
ALTER TABLE "orgs" ADD COLUMN "state" text;--> statement-breakpoint
ALTER TABLE "orgs" ADD COLUMN "city" text;--> statement-breakpoint
ALTER TABLE "orgs" ADD COLUMN "website" text;--> statement-breakpoint
ALTER TABLE "schools" ADD COLUMN "unitid" text;--> statement-breakpoint
ALTER TABLE "schools" ADD COLUMN "country" text DEFAULT 'US' NOT NULL;--> statement-breakpoint
ALTER TABLE "schools" ADD COLUMN "city" text;--> statement-breakpoint
ALTER TABLE "schools" ADD COLUMN "website" text;--> statement-breakpoint
ALTER TABLE "schools" ADD COLUMN "domains" text[] DEFAULT '{}'::text[] NOT NULL;--> statement-breakpoint
ALTER TABLE "schools" ADD COLUMN "source" text DEFAULT 'curated' NOT NULL;--> statement-breakpoint
CREATE INDEX "orgs_name_trgm" ON "orgs" USING gin ("name" gin_trgm_ops);--> statement-breakpoint
CREATE INDEX "schools_name_trgm" ON "schools" USING gin ("name" gin_trgm_ops);--> statement-breakpoint
ALTER TABLE "orgs" ADD CONSTRAINT "orgs_external_id_unique" UNIQUE("external_id");--> statement-breakpoint
ALTER TABLE "schools" ADD CONSTRAINT "schools_unitid_unique" UNIQUE("unitid");