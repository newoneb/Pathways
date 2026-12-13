CREATE TABLE "cohort_snapshots" (
	"run_id" integer PRIMARY KEY NOT NULL,
	"people" integer NOT NULL,
	"data" text NOT NULL,
	"pages" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
