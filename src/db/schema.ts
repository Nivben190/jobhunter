import {
  pgTable, text, timestamp, boolean, integer, jsonb, uniqueIndex, index, primaryKey,
} from "drizzle-orm/pg-core";
import { BOARDS, type BoardKind } from "../domain/sources";

const id = () => text("id").primaryKey().$defaultFn(() => crypto.randomUUID());
const createdAt = () => timestamp("created_at", { withTimezone: true }).notNull().defaultNow();
const userId = () => text("user_id").notNull().references(() => users.id, { onDelete: "cascade" });

// ---------- People & auth ----------

export const users = pgTable("users", {
  id: id(),
  email: text("email").notNull().unique(),
  name: text("name").notNull(),
  passwordHash: text("password_hash").notNull(),
  emailVerifiedAt: timestamp("email_verified_at", { withTimezone: true }),
  isAdmin: boolean("is_admin").notNull().default(false),
  totpSecret: text("totp_secret"),
  totpEnabled: boolean("totp_enabled").notNull().default(false),
  huntPaused: boolean("hunt_paused").notNull().default(false),
  ghostedDays: integer("ghosted_days").notNull().default(21),
  nudgeDays: integer("nudge_days").notNull().default(10),
  timezone: text("timezone").notNull().default("Asia/Jerusalem"),
  quietStartHour: integer("quiet_start_hour"),
  quietEndHour: integer("quiet_end_hour"),
  /** Per alert-kind channel toggles, e.g. { interview: { telegram: true, push: true } } */
  alertPrefs: jsonb("alert_prefs").$type<AlertPrefs>().notNull().default({}),
  /** A newly scored Job from any Source at or above this Match Score sends a Hot Match Alert. */
  hotScore: integer("hot_score").notNull().default(85),
  /** Applications per week the User aims for (shown on Today). */
  weeklyGoal: integer("weekly_goal").notNull().default(10),
  createdAt: createdAt(),
});

export type AlertKind = "interview" | "offer" | "recruiter_outreach" | "hot_job" | "digest" | "nudge" | "stage_change";
export type Channel = "inapp" | "push" | "telegram" | "email";
export type AlertPrefs = Partial<Record<AlertKind, Partial<Record<Channel, boolean>>>>;

export const sessions = pgTable("sessions", {
  id: text("id").primaryKey(), // sha256 of the cookie token
  userId: userId(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  /** true until the second factor is entered */
  pending2fa: boolean("pending_2fa").notNull().default(false),
  createdAt: createdAt(),
});

export const invites = pgTable("invites", {
  id: id(),
  email: text("email").notNull(),
  tokenHash: text("token_hash").notNull().unique(),
  invitedBy: text("invited_by").references(() => users.id, { onDelete: "set null" }),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  usedAt: timestamp("used_at", { withTimezone: true }),
  createdAt: createdAt(),
});

export const authTokens = pgTable("auth_tokens", {
  id: id(),
  userId: userId(),
  kind: text("kind").$type<"verify_email" | "reset_password" | "extension_pairing" | "telegram_link">().notNull(),
  tokenHash: text("token_hash").notNull().unique(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  usedAt: timestamp("used_at", { withTimezone: true }),
  createdAt: createdAt(),
});

/** External accounts linked to a User: gmail, google calendar, telegram, extension tokens, web-push subscriptions. */
export const connections = pgTable("connections", {
  id: id(),
  userId: userId(),
  provider: text("provider").$type<"gmail" | "telegram" | "extension" | "webpush">().notNull(),
  /** Display label, e.g. the Gmail address or browser name */
  label: text("label"),
  /** Provider-specific state; secrets inside are encrypted with APP_SECRET */
  data: jsonb("data").$type<Record<string, unknown>>().notNull().default({}),
  /** Lookup key, e.g. sha256(extension token), telegram chat id, gmail address */
  lookupKey: text("lookup_key"),
  createdAt: createdAt(),
}, (t) => [index("connections_user_idx").on(t.userId), index("connections_lookup_idx").on(t.provider, t.lookupKey)]);

// ---------- Jobs & applications ----------

export const companies = pgTable("companies", {
  id: id(),
  userId: userId(),
  name: text("name").notNull(),
  normalizedName: text("normalized_name").notNull(),
  domains: jsonb("domains").$type<string[]>().notNull().default([]),
  createdAt: createdAt(),
}, (t) => [uniqueIndex("companies_user_name_uq").on(t.userId, t.normalizedName)]);

export { BOARDS, type BoardKind } from "../domain/sources";
export const SOURCES = ["email", "linkedin", ...BOARDS, "extension", "manual"] as const;
export type Source = (typeof SOURCES)[number];

export const jobs = pgTable("jobs", {
  id: id(),
  userId: userId(),
  companyId: text("company_id").notNull().references(() => companies.id, { onDelete: "cascade" }),
  title: text("title").notNull(),
  location: text("location"),
  url: text("url"),
  description: text("description"),
  dedupeKey: text("dedupe_key").notNull(),
  postedAt: timestamp("posted_at", { withTimezone: true }),
  firstSeenAt: timestamp("first_seen_at", { withTimezone: true }).notNull().defaultNow(),
  savedAt: timestamp("saved_at", { withTimezone: true }),
  dismissedAt: timestamp("dismissed_at", { withTimezone: true }),
  matchScore: integer("match_score"),
  matchReason: text("match_reason"),
  matchProfileVersion: integer("match_profile_version"),
  /** Applicant count as last seen on the job page (LinkedIn "26 applicants" / "38 people clicked apply") */
  applicants: integer("applicants"),
  /** Set when the job stops accepting applications or disappears from its careers board; closed Jobs are hidden. */
  closedAt: timestamp("closed_at", { withTimezone: true }),
  /** "On-site" | "Hybrid" | "Remote" when known */
  workplace: text("workplace"),
  /** When a Hot Match Alert went out for this Job (each Job alerts at most once). */
  alertedAt: timestamp("alerted_at", { withTimezone: true }),
  /** AI-written Apply Kit: cover letter, pitch and answers tailored to this Job. */
  applyKit: jsonb("apply_kit").$type<ApplyKit>(),
}, (t) => [uniqueIndex("jobs_user_dedupe_uq").on(t.userId, t.dedupeKey), index("jobs_user_seen_idx").on(t.userId, t.firstSeenAt)]);

export type ApplyKit = {
  coverLetter: string;
  pitch: string;
  fitBullets: string[];
  gaps: string[];
  answers: { question: string; answer: string }[];
  profileVersion: number;
  createdAt: string;
};

export const jobSources = pgTable("job_sources", {
  id: id(),
  jobId: text("job_id").notNull().references(() => jobs.id, { onDelete: "cascade" }),
  source: text("source").$type<Source>().notNull(),
  externalId: text("external_id"),
  url: text("url"),
  seenAt: timestamp("seen_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [uniqueIndex("job_sources_uq").on(t.jobId, t.source)]);

export const STAGES = ["applied", "viewed", "interviewing", "offer", "hired", "rejected", "withdrawn", "ghosted"] as const;
export type Stage = (typeof STAGES)[number];

export const applications = pgTable("applications", {
  id: id(),
  userId: userId(),
  jobId: text("job_id").notNull().unique().references(() => jobs.id, { onDelete: "cascade" }),
  companyId: text("company_id").notNull().references(() => companies.id, { onDelete: "cascade" }),
  stage: text("stage").$type<Stage>().notNull().default("applied"),
  /** Stage to return to if a Ghosted Application receives a new Signal */
  stageBeforeGhosted: text("stage_before_ghosted").$type<Stage>(),
  source: text("source").$type<Source>().notNull(),
  appliedAt: timestamp("applied_at", { withTimezone: true }).notNull().defaultNow(),
  lastSignalAt: timestamp("last_signal_at", { withTimezone: true }).notNull().defaultNow(),
  nudgedAt: timestamp("nudged_at", { withTimezone: true }),
  salaryExpectation: text("salary_expectation"),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  createdAt: createdAt(),
}, (t) => [index("applications_user_idx").on(t.userId, t.stage)]);

// ---------- Email intake ----------

export const jobEmails = pgTable("job_emails", {
  id: id(),
  userId: userId(),
  gmailMessageId: text("gmail_message_id").notNull(),
  threadId: text("thread_id"),
  fromAddress: text("from_address").notNull(),
  fromName: text("from_name"),
  subject: text("subject").notNull(),
  snippet: text("snippet"),
  /** Full text; trimmed to null after 12 months (Retention) */
  body: text("body"),
  receivedAt: timestamp("received_at", { withTimezone: true }).notNull(),
  processedAt: timestamp("processed_at", { withTimezone: true }),
  createdAt: createdAt(),
}, (t) => [uniqueIndex("job_emails_msg_uq").on(t.userId, t.gmailMessageId)]);

export const SIGNAL_KINDS = ["applied", "viewed", "interview", "offer", "rejected", "recruiter_outreach", "other"] as const;
export type SignalKind = (typeof SIGNAL_KINDS)[number];

export const signals = pgTable("signals", {
  id: id(),
  userId: userId(),
  applicationId: text("application_id").references(() => applications.id, { onDelete: "set null" }),
  jobEmailId: text("job_email_id").references(() => jobEmails.id, { onDelete: "set null" }),
  kind: text("kind").$type<SignalKind>().notNull(),
  companyName: text("company_name").notNull(),
  roleTitle: text("role_title"),
  summary: text("summary").notNull(),
  source: text("source").$type<Source>().notNull(),
  occurredAt: timestamp("occurred_at", { withTimezone: true }).notNull(),
  /** applied: attached to an Application · needs_review: waiting for the User · dismissed: User discarded */
  status: text("status").$type<"applied" | "needs_review" | "dismissed">().notNull(),
  /** Candidate Application ids when status = needs_review */
  candidates: jsonb("candidates").$type<string[]>().notNull().default([]),
  reviewReason: text("review_reason"),
  createdAt: createdAt(),
}, (t) => [index("signals_user_status_idx").on(t.userId, t.status), index("signals_app_idx").on(t.applicationId)]);

export const activity = pgTable("activity", {
  id: id(),
  userId: userId(),
  applicationId: text("application_id").references(() => applications.id, { onDelete: "cascade" }),
  kind: text("kind").$type<"application_created" | "stage_changed" | "job_added">().notNull(),
  description: text("description").notNull(),
  /** Enough state to reverse the change */
  undo: jsonb("undo").$type<UndoPayload>().notNull(),
  undoneAt: timestamp("undone_at", { withTimezone: true }),
  createdAt: createdAt(),
}, (t) => [index("activity_user_idx").on(t.userId, t.createdAt)]);

export type UndoPayload =
  | { type: "delete_application"; applicationId: string }
  | { type: "restore_stage"; applicationId: string; stage: Stage; stageBeforeGhosted: Stage | null }
  | { type: "none" };

// ---------- Working an application ----------

export const interviews = pgTable("interviews", {
  id: id(),
  userId: userId(),
  applicationId: text("application_id").notNull().references(() => applications.id, { onDelete: "cascade" }),
  kind: text("kind").$type<"hr" | "technical" | "home_assignment" | "manager" | "final" | "other">().notNull().default("other"),
  scheduledAt: timestamp("scheduled_at", { withTimezone: true }),
  notes: text("notes"),
  prepSheet: text("prep_sheet"),
  calendarEventId: text("calendar_event_id"),
  createdAt: createdAt(),
});

export const contacts = pgTable("contacts", {
  id: id(),
  userId: userId(),
  companyId: text("company_id").references(() => companies.id, { onDelete: "cascade" }),
  applicationId: text("application_id").references(() => applications.id, { onDelete: "set null" }),
  kind: text("kind").$type<"recruiter" | "hiring_manager" | "connection" | "other">().notNull(),
  name: text("name").notNull(),
  title: text("title"),
  email: text("email"),
  phone: text("phone"),
  linkedinUrl: text("linkedin_url"),
  createdAt: createdAt(),
}, (t) => [index("contacts_company_idx").on(t.userId, t.companyId)]);

export const notes = pgTable("notes", {
  id: id(),
  userId: userId(),
  applicationId: text("application_id").notNull().references(() => applications.id, { onDelete: "cascade" }),
  body: text("body").notNull(),
  createdAt: createdAt(),
});

// ---------- Finding jobs ----------

export const searchProfiles = pgTable("search_profiles", {
  userId: text("user_id").primaryKey().references(() => users.id, { onDelete: "cascade" }),
  cvText: text("cv_text"),
  cvFileName: text("cv_file_name"),
  targetTitles: jsonb("target_titles").$type<string[]>().notNull().default([]),
  locations: jsonb("locations").$type<string[]>().notNull().default([]),
  remoteOk: boolean("remote_ok").notNull().default(true),
  seniority: text("seniority"),
  mustHaves: jsonb("must_haves").$type<string[]>().notNull().default([]),
  dealBreakers: jsonb("deal_breakers").$type<string[]>().notNull().default([]),
  version: integer("version").notNull().default(1),
  /** Contact details the extension fills into application forms (never submitted by it). */
  applicant: jsonb("applicant").$type<ApplicantInfo>().notNull().default({}),
  /** Job-search pages (LinkedIn / MyGreenhouse URLs) the extension reads every few hours. Empty = built from target titles. */
  searchUrls: jsonb("search_urls").$type<string[]>().notNull().default([]),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export type ApplicantInfo = Partial<Record<"firstName" | "lastName" | "email" | "phone" | "city" | "linkedin" | "github" | "website", string>>;

export const watchedCompanies = pgTable("watched_companies", {
  id: id(),
  userId: userId(),
  companyId: text("company_id").notNull().references(() => companies.id, { onDelete: "cascade" }),
  board: text("board").$type<BoardKind>().notNull(),
  /** Board identifier: greenhouse/lever/ashby slug, or "uid:token" for Comeet */
  boardToken: text("board_token").notNull(),
  careersUrl: text("careers_url"),
  lastCheckedAt: timestamp("last_checked_at", { withTimezone: true }),
  lastError: text("last_error"),
  createdAt: createdAt(),
}, (t) => [uniqueIndex("watched_uq").on(t.userId, t.board, t.boardToken)]);

// ---------- Alerts ----------

export const notifications = pgTable("notifications", {
  id: id(),
  userId: userId(),
  kind: text("kind").$type<AlertKind>().notNull(),
  title: text("title").notNull(),
  body: text("body"),
  url: text("url"),
  readAt: timestamp("read_at", { withTimezone: true }),
  createdAt: createdAt(),
}, (t) => [index("notifications_user_idx").on(t.userId, t.createdAt)]);

// ---------- System ----------

export const aiUsage = pgTable("ai_usage", {
  day: text("day").notNull(),
  requests: integer("requests").notNull().default(0),
}, (t) => [primaryKey({ columns: [t.day] })]);
