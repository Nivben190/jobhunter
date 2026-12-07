# Tickets

Vocabulary follows [CONTEXT.md](../../CONTEXT.md). Decisions: [ADRs](../adr/).
Status: `[ ]` todo · `[~]` built, needs live verification · `[x]` done and tested.

## M0 — Foundation
- [x] **T01 Scaffold** — Next.js (App Router, TS, Tailwind) monorepo-ish layout: `/` web app, `/extension` Chrome extension. Drizzle ORM; PGlite locally, Neon in production (`DATABASE_URL` switches). Vitest.
  _Done when:_ `npm run dev` serves the app with zero external setup; `npm test` passes.
- [x] **T02 Schema** — Users, sessions, invites, companies, jobs, job_sources, applications, signals, job_emails, activity, interviews, contacts, notes, search_profiles, watched_companies, notifications, connections (gmail/telegram/extension tokens). Every user-owned row carries `user_id`.
- [x] **T03 Auth** — Invite-only register; email+password (scrypt); DB sessions in httpOnly cookie; email verification; forgot/reset password; optional TOTP 2FA; first-run bootstrap creates the Admin.
  _Done when:_ register without Invite is refused; every data query is scoped by the session's User.
- [x] **T04 App shell** — Sidebar (desktop) / bottom tabs (mobile); Today, Applications, Jobs, Insights, Settings; light/dark; Stage colour tokens; PWA manifest.

## M1 — Tracking core
- [x] **T05 Stage rules + Activity** — Pure Stage transition module (Signals forward-only; User may set any Stage; Withdrawn User-only; Ghosted reverts on any later Signal). Every automatic change writes an Activity row with an undo payload.
- [x] **T06 Applications board** — Kanban by Stage (drag to move) + table toggle; side panel with timeline (Job Emails, Signals, Interviews, Contacts, notes).
- [x] **T07 Jobs & Apply** — Jobs list/search, Saved Jobs, Dismissed Jobs; "Apply ↗" opens the job link and prompts "Did you apply?" → creates Application.

## M2 — Email intake
- [~] **T08 Gmail connect** — Google OAuth (gmail.readonly), tokens stored per User, disconnect revokes.
- [x] **T09 Rule pre-filter** — Known portal senders + domains of the User's Companies + recruiting phrases (EN+HE). No AI. Non-job mail is never stored.
- [~] **T10 AI reader** — Provider interface; Gemini free-tier implementation with JSON schema output → Signals + Recommendations. Fake provider for tests.
- [x] **T11 Signal matching** — Company-first match; role match → apply to Application; no Application + "applied" Signal → create one; ambiguous → Needs Review. Recommendations → Jobs, never Applications.
- [~] **T12 Backfill** — 90-day scan, resumable, respects AI daily quota.
- [~] **T13 Gmail push** — Pub/Sub push endpoint + `watch` renewal; history-id incremental sync.

## M3 — Finding jobs
- [x] **T14 Search Profile** — CV upload (PDF → text), target titles, locations, seniority, must-haves, deal-breakers.
- [~] **T15 Match Score** — AI score 0–100 + one-sentence reason; cached per Job×Profile version.
- [x] **T16 Daily Picks** — Top 10, score ≥ 60, last 48h, excludes applied/dismissed; badge for Companies that rejected the User in 90 days.
- [x] **T17 Watched Companies** — Board fetchers: Greenhouse, Lever, Ashby, Comeet; auto-detect from careers URL; auto-suggest Companies the User applied to.
- [x] **T18 Duplicate merging** — One Job across Sources (normalised company + title + location).

## M4 — Alerts
- [x] **T19 In-app notifications** — Bell, unread count, per-type toggles, quiet hours.
- [~] **T20 Telegram** — Bot link flow (`/start <code>`), Alert delivery.
- [~] **T21 Web push** — VAPID, service worker.
- [~] **T22 Morning Digest** — Email + Telegram summary.
- [x] **T23 Schedulers** — Ghosted, Follow-up Nudges (with drafted message), board polling, digest; cron endpoints protected by secret; GitHub Actions workflow.

## M5 — Extension
- [x] **T24 Extension scaffold + pairing** — MV3; pairs to a User via one-time code → extension token.
- [x] **T25 Track this job** — Button on job pages (LinkedIn, Greenhouse, Lever, Ashby, Comeet, generic).
- [~] **T26 MyGreenhouse sync** — Read applications + active/inactive → Signals (inactive w/o email → Rejected).
- [~] **T27 LinkedIn sync** — Applied Jobs + notifications → Signals.
- [~] **T28 LinkedIn connections** — Connections → Contacts by Company.

## M6 — v1 extras
- [x] **T29 Insights** — Funnel, response rate by Source/title/week.
- [~] **T30 Interviews & Prep Sheets** — Interview rounds; AI Prep Sheet; Google Calendar event creation.
- [x] **T31 Referral finder** — Contacts at Daily Picks' Companies + drafted Referral Request.
- [x] **T32 Notes & Contacts** — Per-Application notes, Contacts, salary expectation.
- [x] **T33 Data rights** — Export (CSV/JSON), disconnect, delete account (hard delete), Hired → Paused Hunt + resume.
- [x] **T34 Retention** — Job Email bodies > 12 months trimmed to Signals.

## M7 — Ship
- [x] **T35 Deploy** — Vercel Hobby + Neon + GitHub Actions; setup guide for Google Cloud (OAuth testing mode, Pub/Sub), Gemini key, Telegram bot, Resend.

## Verification notes (2026-12-07)
- 41 automated tests pass (domain rules + full intake pipeline on embedded Postgres with the three real example emails, extension API).
- Verified in the browser: register (bootstrap Admin), board drag/drop, side panel, Today, Insights, dark mode, Watched Company against Payoneer's live Greenhouse board, cron endpoints.
- `[~]` items need real credentials or live pages: Gmail OAuth/push, Gemini output quality, Telegram, web push, Calendar, and the extension's LinkedIn/MyGreenhouse page readers (selectors are best-effort until run against your logged-in pages).
