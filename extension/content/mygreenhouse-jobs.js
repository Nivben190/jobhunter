// MyGreenhouse job search (/jobs/search). Only YOUR searches are read: the address must carry query= or location=
// (the page without a search is a generic, mostly-US feed). Card links: /jobs/<board token>/<job id>;
// pieces: [logo letter?, title, company, "Hybrid"|"In person"|"Remote", location, salary?, "+ 2 more"?, "Posted · 1 month ago"|"Viewed · Just now"].
(() => {
  let lastSearch = null;
  const WORKPLACE = { hybrid: "Hybrid", "in person": "On-site", remote: "Remote" };

  async function capture() {
    if (location.pathname !== "/jobs/search") return;
    const q = new URLSearchParams(location.search);
    if (!q.get("query") && !q.get("location")) return;
    const search = location.search;
    if (search === lastSearch) return;
    lastSearch = search;
    const card = () => [...document.querySelectorAll('a[href^="/jobs/"]')].filter((a) => /^\/jobs\/[^/]+\/\d+/.test(a.getAttribute("href")));
    if (!(await JH.waitFor(() => card().length, 15000)) || location.search !== search) return;
    await JH.scrollToBottom(12, "body"); // results load as you scroll
    if (location.search !== search) return;

    const byId = new Map();
    for (const a of card()) {
      const [, token, id] = a.getAttribute("href").match(/^\/jobs\/([^/]+)\/(\d+)/);
      if (byId.has(id)) continue;
      const p = JH.parts(a).filter((t) => t.length > 1); // drop the one-letter logo placeholder
      const [title, companyName] = p;
      const wpIdx = p.findIndex((t) => WORKPLACE[t.toLowerCase()]);
      const loc = wpIdx >= 0 ? p[wpIdx + 1] : p[2];
      const posted = p.find((t) => /^posted\b/i.test(t)) || "";
      if (!title || !companyName || companyName.length > 80) continue;
      byId.set(id, {
        title, companyName, location: loc && !/^\$|^\+ \d+ more$|^(posted|viewed)\b/i.test(loc) ? loc : null,
        workplace: wpIdx >= 0 ? WORKPLACE[p[wpIdx].toLowerCase()] : null,
        url: `https://job-boards.greenhouse.io/${token}/jobs/${id}`, externalId: id,
        postedAt: JH.relativeToIso(posted.replace(/^posted\s*·?\s*/i, "")),
      });
    }
    await JH.send({ type: "jobs", source: "greenhouse", items: [...byId.values()] });
  }

  capture();
  // Single-page app: a new search changes the address without reloading.
  setInterval(capture, 2000);
})();
