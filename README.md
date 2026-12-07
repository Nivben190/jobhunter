# Job Hunt

A personal job-search tracker for you and a few invited friends: it reads job-related email, syncs LinkedIn and MyGreenhouse
through a read-only Chrome extension, watches companies' careers boards, and turns all of it into one dashboard.

- **Today** — Alerts, Daily Picks (AI Match Score vs your CV), Needs Review, Follow-up Nudges, Activity with Undo
- **Applications** — board by Stage (drag to move) or table; timeline of every Job Email, Interviews with AI Prep Sheets + Google Calendar, Contacts, Referral Requests, notes
- **Jobs** — everything found, Saved Jobs, Watched Companies (Greenhouse / Lever / Ashby / Comeet)
- **Insights** — funnel, response rate by Source and role, weekly volume
- **Settings** — Search Profile + CV, Gmail / Telegram / push / extension, alert channels + quiet hours, 2FA, export, pause, delete, invites

Vocabulary: [CONTEXT.md](CONTEXT.md) · Decisions: [docs/adr](docs/adr) · Work items: [docs/tickets](docs/tickets/README.md) · Setup: [docs/SETUP.md](docs/SETUP.md)

## Run locally
```bash
npm install
npm run dev        # http://localhost:3000 — first account you register is the Admin
npm test           # domain + integration tests (embedded Postgres, fake AI)
```
No external services are needed to start; Gmail, Gemini, Telegram, push and email switch on as you add keys (see docs/SETUP.md).

## Layout
```
src/domain/     pure rules: Stages, Signal matching, pre-filter, name normalisation (unit-tested)
src/server/     services: intake, tracking, AI, Gmail, boards, scoring, alerts, scheduler, extension API
src/app/        Next.js App Router pages, server actions, API routes
extension/      Chrome MV3 extension (no build step)
drizzle/        SQL migrations (generated: npm run db:generate)
```
