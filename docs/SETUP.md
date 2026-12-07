# Setup — everything on free tiers

The app runs locally with **zero setup** (`npm install && npm run dev`; embedded Postgres in `.data/`).
Each integration below is optional and switches on when its env vars are set. Copy `.env.example` to `.env.local`.

## 1. Core
```
APP_URL=http://localhost:3000          # your Vercel URL in production
APP_SECRET=<random 64 hex>             # node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
CRON_SECRET=<another random string>
```
The **first account you register becomes the Admin**. After that, registration is invite-only (Settings → Invites).

## 2. Gemini (AI reader, free tier)
1. https://aistudio.google.com/apikey → *Create API key* (no billing needed).
2. `GEMINI_API_KEY=...`. Keep `AI_DAILY_LIMIT` under the free tier's daily request quota for your model (check the current numbers in AI Studio).
3. Free-tier inputs may be used by Google to improve its products (ADR 0002). Only job-related emails, job descriptions and your CV are sent.

## 3. Google OAuth — Gmail (read-only) + Calendar
1. https://console.cloud.google.com → create a project.
2. *APIs & Services → Library*: enable **Gmail API**, **Google Calendar API**, **Cloud Pub/Sub API**.
3. *OAuth consent screen*: External, **Publishing status: Testing**. Add scopes `gmail.readonly`, `calendar.events`. Under **Test users** add your Gmail and each invited friend's Gmail (max 100).
4. *Credentials → Create OAuth client ID → Web application*. Authorized redirect URIs:
   `http://localhost:3000/api/google/callback` and `https://<your-app>.vercel.app/api/google/callback`.
5. Set `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`.
6. Note: in Testing mode Google expires refresh tokens after **7 days**. When that happens the app shows a Gmail error in Settings → just click *Connect Gmail* again. (Avoiding this requires publishing the app, which for `gmail.readonly` means Google's paid security assessment — out of scope per ADR 0001.)

### Gmail push (real-time) — optional; without it mail is checked every 2 hours
1. *Pub/Sub → Topics → Create* `gmail-push`. Set `GMAIL_PUBSUB_TOPIC=projects/<project-id>/topics/gmail-push`.
2. On the topic → *Permissions → Add principal* `gmail-api-push@system.gserviceaccount.com` with role **Pub/Sub Publisher**.
3. *Create subscription* → Delivery type **Push** → endpoint `https://<your-app>.vercel.app/api/google/push?token=<GMAIL_PUSH_TOKEN>` (choose any random token and set `GMAIL_PUSH_TOKEN`).
Push needs a public HTTPS URL, so it works once deployed (not on localhost).

## 4. Email sending (verification, invites, resets, Morning Digest)
Without config, emails are printed in the server console (fine locally).
Resend free tier: https://resend.com → API key → `RESEND_API_KEY`. With the default `onboarding@resend.dev` sender Resend only delivers to your own address; verify a domain to send to friends.

## 5. Telegram
1. Talk to **@BotFather** → `/newbot` → get the token. Set `TELEGRAM_BOT_TOKEN` and `TELEGRAM_BOT_USERNAME` (without @).
2. Choose `TELEGRAM_WEBHOOK_SECRET` (random), then register the webhook once deployed:
   ```
   curl "https://api.telegram.org/bot<TOKEN>/setWebhook?url=https://<your-app>.vercel.app/api/telegram/webhook&secret_token=<TELEGRAM_WEBHOOK_SECRET>"
   ```
3. In the app: Settings → Connections → *Link Telegram*.

## 6. Web push
`npx web-push generate-vapid-keys` → `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT=mailto:<you>`.
On iPhone, push works only after *Share → Add to Home Screen*.

## 7. Deploy (Vercel Hobby + Neon)
1. Push this folder to a private GitHub repo.
2. https://vercel.com → *Add New Project* → import the repo.
3. *Storage → Neon (Postgres)* free tier, or create a DB at https://neon.tech and copy its connection string to `DATABASE_URL`. Migrations run automatically on first request.
4. Add all env vars from `.env.example` in *Project → Settings → Environment Variables*. Set `APP_URL` to the production URL.
5. `vercel.json` schedules the **daily** job (Ghosted, Nudges, Morning Digest, Retention, Gmail watch renewal). Vercel sends `CRON_SECRET` automatically.
6. GitHub → repo *Settings → Secrets and variables → Actions*: add `APP_URL` and `CRON_SECRET`. `.github/workflows/cron.yml` runs the **every-2-hours** job (mail fallback, Backfill, Watched Companies, scoring).

## 8. Chrome extension
1. `chrome://extensions` → enable *Developer mode* → *Load unpacked* → select the `extension/` folder.
2. In the app: Settings → Connections → Chrome extension → *Get pairing code*.
3. Click the extension icon → enter your app URL + the code → *Pair*.
4. It syncs once a day (opening LinkedIn Applied Jobs, notifications and MyGreenhouse in background tabs that close themselves), connections weekly, or on demand from the popup. On any job page, the popup offers **Save job** / **I applied**.
5. LinkedIn and MyGreenhouse change their page layouts from time to time; if a sync reports "nothing found on page", the reader in `extension/content/` needs a selector update. Email intake keeps working regardless.
