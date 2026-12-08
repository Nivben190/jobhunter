// LinkedIn Jobs home (/jobs/): "Jobs that match your profile" + "More jobs for you".
// Card pieces: [title, (title again), company, "•", location, badges…]; link carries ?currentJobId=<id>.
// These become Jobs on your dashboard (scored against your Search Profile → Daily Picks), never Applications.
(async () => {
  if (location.pathname !== "/jobs/") return;
  const ok = await JH.waitFor(() => document.querySelector('main a[href*="currentJobId="], main a[href*="/jobs/view/"]'), 15000);
  if (!ok) return JH.send({ type: "jobs", items: [] });
  await JH.scrollToBottom(15); // "More jobs for you" loads as you scroll (stops early when the list ends)

  const byId = new Map();
  for (const a of document.querySelectorAll('main a[href*="currentJobId="], main a[href*="/jobs/view/"]')) {
    const id = JH.jobId(a.href);
    if (!id || byId.has(id)) continue;
    const p = JH.parts(JH.cardOf(a, 4));
    const title = JH.cleanTitle(p[0]);
    const rest = p.slice(1).filter((t) => JH.cleanTitle(t) !== title);
    const dot = rest.indexOf("•");
    const companyName = dot > 0 ? rest[dot - 1] : rest[0];
    const location = dot >= 0 ? rest[dot + 1] : null;
    if (!title || !companyName || companyName.length > 80) continue;
    const postedText = rest.find((t) => /^(posted|reposted)\b/i.test(t) || /^\d+\s+\w+\s+ago$/i.test(t)) || "";
    byId.set(id, {
      title, companyName, location, url: `https://www.linkedin.com/jobs/view/${id}/`, externalId: id,
      postedAt: JH.relativeToIso(postedText),
      closed: rest.some((t) => /(no longer|not currently) accepting applications/i.test(t)) || undefined,
    });
  }
  await JH.send({ type: "jobs", items: [...byId.values()] });
})();
