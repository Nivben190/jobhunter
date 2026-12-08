ALTER TABLE "jobs" ADD COLUMN "alerted_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "jobs" ADD COLUMN "apply_kit" jsonb;--> statement-breakpoint
ALTER TABLE "search_profiles" ADD COLUMN "applicant" jsonb DEFAULT '{}'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "search_profiles" ADD COLUMN "search_urls" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "hot_score" integer DEFAULT 85 NOT NULL;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "weekly_goal" integer DEFAULT 10 NOT NULL;--> statement-breakpoint
-- Jobs already on the dashboard were seen before Hot Match Alerts covered every Source; don't alert them retroactively.
UPDATE "jobs" SET "alerted_at" = now();