# Job Hunt Tracker

A personal job-search tool for a user (and a few invited friends) that gathers their job hunt — applications, employer emails, LinkedIn activity and fresh job openings — into one dashboard.

## Language

### People

**User**:
A person with their own login whose job hunt the system tracks. A User's Applications, Job Emails and CV are visible only to them.
_Avoid_: Account, member, candidate

**Admin**:
The User who owns the installation and can invite or remove other Users, but cannot see their data.
_Avoid_: Owner, superuser

**Paused Hunt**:
A User's state after marking an Application Hired (or pausing by hand): Daily Picks, Nudges and Digests stop and Ghosted timers freeze until they resume. All data is kept.
_Avoid_: Archived, inactive, finished

**Invite**:
The Admin-issued, single-use link that is the only way to become a User.
_Avoid_: Signup code, referral

### Jobs and applications

**Job**:
One specific open position at a Company (title, location, link). Exists whether or not the User applied, and stays one Job even when seen in several Sources.
_Avoid_: Posting, listing, opening, role (as a noun for the record)

**Company**:
An employer. Groups Jobs and Applications and is the primary key for matching Emails.
_Avoid_: Employer, organization, account

**Application**:
The User's attempt at one Job, with a status and a timeline. Applying to three Jobs at one Company is three Applications.
_Avoid_: Submission, candidacy

**Stage**:
Where an Application currently stands: Applied → Viewed → Interviewing → Offer → Hired, or the closed outcomes Rejected, Withdrawn (User-only) and Ghosted. Signals never move an Application backwards on their own.
_Avoid_: Status, state, phase

**Interview**:
One round within the Interviewing Stage (HR screen, technical, home assignment, final), recorded on the Application's timeline. Rounds are not Stages.
_Avoid_: Round, step, meeting

**Ghosted**:
The Stage an Application enters automatically after a configurable silence (default 21 days) while Applied or Viewed; it reverts if any later Signal arrives.
_Avoid_: Stale, no response, dead

**Saved Job**:
A Job the User flagged as interesting but hasn't applied to. Not an Application and has no Stage.
_Avoid_: Wishlist, bookmarked, draft application

### Finding jobs

**Search Profile**:
What the User is looking for: their CV, target titles, locations/remote, seniority, must-haves and deal-breakers. The basis for every Match Score.
_Avoid_: Preferences, criteria, filters

**Match Score**:
A 0–100 rating of how well a Job fits the User's Search Profile, always shown with a one-sentence reason.
_Avoid_: Fit, relevance, rank

**Daily Picks**:
The top 10 Jobs by Match Score from the last 24–48 hours that the User hasn't applied to or dismissed.
_Avoid_: Top jobs, recommendations (when meaning the curated list), feed

**Dismissed Job**:
A Job the User has rejected from Daily Picks; it never reappears.
_Avoid_: Hidden, ignored, skipped

**Watched Company**:
A Company whose public careers board the system checks regularly for new Jobs, which then compete for Daily Picks.
_Avoid_: Followed company, favorite, target company

### Sources

**Source**:
Where a Signal or Job came from: an Email, a Watched Company's careers board, or an Applicant Portal.
_Avoid_: Channel, integration, provider

**Applicant Portal**:
A candidate-side page that shows the User's own applications and is only readable inside their logged-in browser — e.g. LinkedIn's Applied Jobs, MyGreenhouse.
_Avoid_: Dashboard (reserved for this app's own), account page

### Email intake

**Job Email**:
An email judged job-related and therefore stored and read in full; it appears on the matching Application's timeline. All other emails are checked but never stored.
_Avoid_: Recruiter email, relevant email, message

**Backfill**:
The one-time scan of the last 90 days of a User's mailbox when they first connect it.
_Avoid_: Import, initial sync

**Signal**:
A single job-hunt fact extracted from an Email — e.g. "applied to X", "application viewed", "rejected", "interview invite". One Email may yield several Signals, or none.
_Avoid_: Event, update, notification (when meaning the extracted fact)

**Recommendation**:
A Job suggested inside an Email (e.g. "similar jobs" in a LinkedIn email, a Job Alert). Never creates an Application by itself.
_Avoid_: Suggestion, similar job

**Activity**:
The User-visible log of every change the system made on its own (Application created, status changed), each one undoable. Automatic changes are allowed precisely because they appear here.
_Avoid_: History, audit log, feed

**Needs Review**:
The queue of Signals the system could not confidently attach to exactly one Application, awaiting the User's one-click decision. The system never silently guesses.
_Avoid_: Inbox, unmatched, triage

### Working an application

**Contact**:
A person tied to a Company — a recruiter, hiring manager, or one of the User's LinkedIn connections who works there.
_Avoid_: Recruiter (as a general term), person, lead

**Referral Request**:
An ask to a Contact who works at a Company to refer the User for a specific Job.
_Avoid_: Intro, recommendation

**Prep Sheet**:
The per-Interview briefing: company brief, the Job's requirements against the User's CV, and likely questions.
_Avoid_: Interview notes, cheat sheet

**Insights**:
The analytics view of the User's job hunt — the Stage funnel and response rates by Source, title and week.
_Avoid_: Stats, analytics, reports

### Alerts

**Alert**:
An immediate message for something that needs the User's action now: interview invite, offer, direct recruiter outreach, or a Job scoring 90+ at a Watched Company.
_Avoid_: Notification (too generic), ping

**Morning Digest**:
The single daily summary: Daily Picks, overnight Stage changes, Follow-up Nudges and pending Needs Review items.
_Avoid_: Daily email, newsletter, summary

**Follow-up Nudge**:
A suggestion, with a drafted message, to follow up on an Application that has been silent for a while but isn't yet Ghosted.
_Avoid_: Reminder, ping
