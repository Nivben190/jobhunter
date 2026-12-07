ALTER TABLE "jobs" ADD COLUMN "applicants" integer;--> statement-breakpoint
ALTER TABLE "jobs" ADD COLUMN "closed_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "jobs" ADD COLUMN "workplace" text;