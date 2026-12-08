// A LinkedIn job page you open yourself (/jobs/view/<id>). Passive: nothing is opened or clicked for you.
// Observed layout (2026-12): [company, title, "Location · 1 day ago · 26 applicants", flags (On-site, Full-time,
// "No longer" / "Not currently accepting applications"…), …, "About the job", <requirements text>, …]
(() => {
  let lastId = null;

  async function capture() {
    if (!location.pathname.startsWith("/jobs/view/")) return;
    const id = JH.jobId(location.href);
    if (!id || id === lastId) return;
    lastId = id;
    const main = await JH.waitFor(() => {
      const m = document.querySelector("main");
      return m && /about the job/i.test(m.innerText) ? m : null;
    }, 15000);
    if (!main || JH.jobId(location.href) !== id) return;
    const lines = main.innerText.split("\n").map((s) => s.trim()).filter(Boolean);
    const metaIdx = lines.findIndex((l) => l.includes(" · ") && /\bago\b|applicants|clicked apply/i.test(l));
    if (metaIdx < 2) return;
    const meta = lines[metaIdx].split(" · ").map((s) => s.trim());
    const title = JH.cleanTitle(lines[metaIdx - 1]);
    const companyName = lines[metaIdx - 2];
    const head = lines.slice(0, Math.min(lines.length, metaIdx + 25)).join("\n");
    const about = lines.findIndex((l) => /^about the job$/i.test(l));
    let description = null;
    if (about >= 0) {
      const stop = lines.findIndex((l, i) => i > about && /^(set alert for similar jobs|about the company|show more|people also viewed|looking for talent\?)$/i.test(l));
      description = lines.slice(about + 1, stop > about ? stop : about + 400).join("\n").slice(0, 25000);
    }
    const applicantsText = meta.find((p) => /applicants|clicked apply/i.test(p)) || "";
    const applicants = (applicantsText.match(/(\d[\d,]*)/) || [])[1];
    const detail = {
      externalId: id,
      url: `https://www.linkedin.com/jobs/view/${id}/`,
      title, companyName,
      location: meta[0] || null,
      postedAt: JH.relativeToIso(meta.find((p) => /\bago\b/i.test(p)) || ""),
      applicants: applicants ? Number(applicants.replace(/,/g, "")) : null,
      workplace: (head.match(/^(Remote|Hybrid|On-site)$/m) || [])[1] || null,
      description,
      closed: /(no longer|not currently) accepting applications/i.test(head),
    };
    if (title && companyName) JH.send({ type: "job-detail", job: detail });
  }

  capture();
  // LinkedIn is a single-page app: moving between jobs doesn't reload the page.
  setInterval(capture, 2000);
})();
