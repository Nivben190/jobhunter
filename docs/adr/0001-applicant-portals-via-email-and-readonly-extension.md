# Applicant Portal data comes from emails plus a read-only browser extension — never automated submission

LinkedIn and MyGreenhouse offer no public candidate API for a user's applications or notifications, and scraping/automation risks restricting the user's own account. This is a personal tool (owner + a few invited friends), so we ingest that data two ways, both in v1: (1) parsing the emails the portals and employers already send to the user's Gmail, and (2) a read-only Chrome extension that reads Applicant Portal pages (LinkedIn Applied Jobs and notifications, MyGreenhouse) inside the user's own logged-in browser, plus a "Track this job" button on any job page. The extension syncs when the user visits those pages or at most once a day; it never crawls, clicks or submits. One narrow exception (decided 2026-12-08): to learn posting dates and requirements, it opens, slowly in background tabs (one every 30s, at most 100 a day, each at most once a week), the LinkedIn pages of Jobs already on the dashboard that came only from a list card. "Apply from the site" means opening the job's page for the user to apply manually, then tracking it.

Amendment (2026-12-08), still no automated submission:
- **Job searches**: every 3 hours the extension opens the User's own job-search pages (saved LinkedIn/MyGreenhouse search URLs, at most 8, or LinkedIn searches for their target titles), one every 30s, and reads the results like any list page.
- **Fill, not submit**: on company application forms (Greenhouse, Lever, Ashby, Workable, SmartRecruiters, Recruitee) the extension types the User's contact details and the Job's Apply Kit cover letter into empty fields **only when the User presses "Fill"**. It never uploads files, answers screening questions, or presses Submit; it never acts on LinkedIn Easy Apply.
- **Tracking what was sent**: after the User submits and the page confirms it, the Job becomes an Application automatically, recorded in Activity so it can be undone.
We still refuse fully automatic applying: it risks the User's accounts, sends unreviewed applications under their name, and employers can tell.

## Consequences

- Personal-tool scope lets the Google OAuth app stay in "testing" mode (≤100 named users) and avoid the restricted-scope security assessment. Opening to the public would require revisiting this.
- Extension parsers break when portal page layouts change; email intake remains the backbone so a broken parser degrades data, not the product.
