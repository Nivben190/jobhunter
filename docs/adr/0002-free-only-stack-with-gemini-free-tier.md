# Free-only infrastructure, with Gemini's free tier as the AI reader

The owner requires zero running cost. We host on Vercel Hobby with Neon Postgres (free tiers), use Gmail push via Google Cloud Pub/Sub for real-time mail, and run sub-daily scheduled work through GitHub Actions because Vercel Hobby crons run at most once a day. For AI we use Google Gemini's free tier — the only free option with good quality and Hebrew/English handling — accepting that Google may use unpaid-tier inputs to improve its products.

## Considered Options

- **Claude / other paid APIs** — best fit, rejected solely on cost.
- **Local model (Ollama) on the owner's PC** — private, but only works while the PC is on and would process friends' emails on the Admin's machine, contradicting "Admin cannot see Users' data".
- **Rules only, no AI** — rejected; the owner explicitly wants no per-company hard-coding.

## Consequences

- The job-related pre-filter is rule-based, so non-job emails never reach the AI; only Job Emails, job descriptions and the CV do.
- The AI provider sits behind a swappable boundary so moving to a paid, no-training tier is a config change.
- Free-tier daily limits mean a Backfill may take several days to complete.
- Invited Users are told at Invite time that their Job Emails pass through Google's free AI tier.
