// LinkedIn job lists → Jobs on your dashboard (scored against your Search Profile → Daily Picks / Hot Match Alerts), never Applications.
//  • /jobs/              "Jobs that match your profile" + "More jobs for you"; cards: [title, (title again), company, "•", location, badges…]
//  • /jobs/search/       your own searches (results list on the left); cards: [title, (title again), company, location, badges…, "2 days ago"]
//  • /jobs/collections/  LinkedIn's curated lists ("Top job picks", "Easy Apply"…), same cards as search
// Links carry /jobs/view/<id> or ?currentJobId=<id>. LinkedIn is a single-page app, so the list is read again whenever the search changes.
(async () => {
  const isList = () => location.pathname === "/jobs/" || /^\/jobs\/(search|collections)\//.test(location.pathname);
  // currentJobId only changes which job is open on the right; it isn't a new list.
  const listKey = () => { const u = new URL(location.href); u.searchParams.delete("currentJobId"); return u.pathname + u.search; };
  const LINKS = 'main a[href*="currentJobId="], main a[href*="/jobs/view/"]';
  const LOCATION_LIKE = /,|\((?:remote|hybrid|on-site)\)|\b(remote|israel|district)\b/i;

  async function read() {
    const ok = await JH.waitFor(() => document.querySelector(LINKS), 15000);
    const label = location.pathname === "/jobs/" ? "recommended" : location.pathname.startsWith("/jobs/search") ? "search" : "collection";
    if (!ok) return JH.send({ type: "jobs", label, items: [] });
    await JH.scrollToBottom(15); // lazy lists load as you scroll (stops early when the list ends)

    const byId = new Map();
    for (const a of document.querySelectorAll(LINKS)) {
      const id = JH.jobId(a.href);
      if (!id || byId.has(id)) continue;
      const p = JH.parts(JH.cardOf(a, 4));
      const title = JH.cleanTitle(p[0]);
      const rest = p.slice(1).filter((t) => JH.cleanTitle(t) !== title && !/^\(?with verification\)?$/i.test(t));
      const dot = rest.indexOf("•");
      const companyName = dot > 0 ? rest[dot - 1] : rest[0];
      const location = dot >= 0 ? rest[dot + 1] : rest.slice(1, 3).find((t) => LOCATION_LIKE.test(t)) ?? null;
      if (!title || !companyName || companyName.length > 80 || companyName === title) continue;
      const postedText = rest.find((t) => /^(posted|reposted)\b/i.test(t) || /^\d+\s+\w+\s+ago$/i.test(t)) || "";
      const workplace = (location || "").match(/\((remote|hybrid|on-site)\)/i)?.[1];
      byId.set(id, {
        title, companyName, location: location ? location.replace(/\s*\((remote|hybrid|on-site)\)\s*/i, "").trim() || location : null,
        url: `https://www.linkedin.com/jobs/view/${id}/`, externalId: id,
        postedAt: JH.relativeToIso(postedText),
        workplace: workplace ? workplace[0].toUpperCase() + workplace.slice(1).toLowerCase() : undefined,
        closed: rest.some((t) => /(no longer|not currently) accepting applications/i.test(t)) || undefined,
      });
    }
    await JH.send({ type: "jobs", label, items: [...byId.values()] });
  }

  let last = null;
  for (;;) {
    if (isList() && listKey() !== last) {
      last = listKey();
      await JH.sleep(1500); // let the new results render
      await read();
    }
    await JH.sleep(2000);
  }
})();
