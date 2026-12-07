// LinkedIn notifications, Jobs filter (/notifications/?filter=jobs_all). Only job-hunt items leave the browser.
// Observed wordings:
//   "Your application was viewed for {role} at {company} 5h"
//   "Your resume was downloaded for the {role} job at {company} 9h"
//   "A hiring manager thinks you're qualified and would like you to apply for a job at {company}: {role}. 3d"
//   "{role} at {company} and 5 other recommendations for you. View jobs"
//   "Help {person} hire for ..."  -> ignored
(async () => {
  if (!location.search.includes("filter=jobs")) return;
  const ok = await JH.waitFor(() => document.querySelector('main a[href*="/jobs/"]'), 15000);
  if (!ok) return JH.send({ type: "portal", portal: "linkedin_notifications", items: [] });
  await JH.scrollToBottom(2);

  const seen = new Set();
  const items = [];
  const jobs = [];
  for (const a of document.querySelectorAll('main a[href*="/jobs/view/"], main a[href*="/jobs/search"]')) {
    let el = a;
    for (let i = 0; i < 10 && el && (el.innerText || "").trim().length < 40; i++) el = el.parentElement;
    if (!el || seen.has(el)) continue;
    seen.add(el);
    const raw = el.innerText.replace(/\s+/g, " ").trim();
    const when = JH.relativeToIso((raw.match(/\s(\d+\s*(?:mo|m|h|d|w|y))\s*$/) || [])[1]);
    const text = raw.replace(/\s*(Share job)?\s*\d+\s*(mo|m|h|d|w|y)\s*$/i, "").trim();
    const id = JH.jobId(a.href);
    const url = id ? `https://www.linkedin.com/jobs/view/${id}/` : null;
    let m;
    if ((m = text.match(/^Your application was viewed for (.+?) at (.+)$/i))) {
      items.push({ kind: "viewed", roleTitle: m[1], companyName: m[2], occurredAt: when, url, externalId: id, summary: "Application viewed (LinkedIn)" });
    } else if ((m = text.match(/^Your resume was downloaded for the (.+?) job at (.+)$/i))) {
      items.push({ kind: "viewed", roleTitle: m[1], companyName: m[2], occurredAt: when, url, externalId: id, summary: "Resume downloaded (LinkedIn)" });
    } else if ((m = text.match(/would like you to apply for a job at (.+?):\s*(.+?)\.?$/i))) {
      items.push({ kind: "recruiter_outreach", companyName: m[1], roleTitle: m[2], occurredAt: when, url, externalId: id, summary: "A hiring manager invited you to apply (LinkedIn)" });
      jobs.push({ companyName: m[1], title: m[2], url, externalId: id });
    } else if ((m = text.match(/^(.+?) at (.+?) and \d+ other recommendations/i))) {
      jobs.push({ companyName: m[2], title: m[1], url: null, externalId: null });
    }
  }
  if (jobs.length) await JH.send({ type: "jobs", items: jobs, keepTab: true });
  await JH.send({ type: "portal", portal: "linkedin_notifications", items });
})();
