CREATE TABLE "decision_feedback" (
	"id" serial PRIMARY KEY NOT NULL,
	"page" text NOT NULL,
	"answer" text NOT NULL,
	"note" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
