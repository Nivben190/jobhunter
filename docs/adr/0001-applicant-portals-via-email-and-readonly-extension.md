# Applicant Portal data comes from emails plus a read-only browser extension — never automated submission

LinkedIn and MyGreenhouse offer no public candidate API for a user's applications or notifications, and scraping/automation risks restricting the user's own account. This is a personal tool (owner + a few invited friends), so we ingest that data two ways, both in v1: (1) parsing the emails the portals and employers already send to the user's Gmail, and (2) a read-only Chrome extension that reads Applicant Portal pages (LinkedIn Applied Jobs and notifications, MyGreenhouse) inside the user's own logged-in browser, plus a "Track this job" button on any job page. The extension syncs when the user visits those pages or at most once a day; it never crawls, clicks or submits. One narrow exception (decided 2026-12-08): to learn posting dates and requirements, it opens, slowly in background tabs (one every ~45s, at most 25 a day, each at most once a week), the LinkedIn pages of Jobs already on the dashboard that came only from a list card. "Apply from the site" means opening the job's page for the user to apply manually, then tracking it.

## Consequences

- Personal-tool scope lets the Google OAuth app stay in "testing" mode (≤100 named users) and avoid the restricted-scope security assessment. Opening to the public would require revisiting this.
- Extension parsers break when portal page layouts change; email intake remains the backbone so a broken parser degrades data, not the product.
