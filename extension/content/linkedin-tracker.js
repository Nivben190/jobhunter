// LinkedIn Job tracker (/jobs-tracker/?stage=applied|interview). Card = link to /jobs/view/<id> whose text pieces are:
//   [title, (title again if "Verified job"), "Company · Location", "Applied 7h ago", "(Posted 8h ago)"]
(async () => {
  const stage = new URLSearchParams(location.search).get("stage");
  if (stage !== "applied" && stage !== "interview") return;
  const portal = "linkedin_applied";
  const found = await JH.waitFor(() => document.querySelector('main a[href*="/jobs/view/"]') || /no jobs here/i.test(document.body.innerText), 15000);
  if (!found) return JH.send({ type: "portal", portal, items: [], note: `stage=${stage}` });
  await JH.scrollToBottom(3);

  const byId = new Map();
  for (const a of document.querySelectorAll('main a[href*="/jobs/view/"]')) {
    const id = JH.jobId(a.href);
    if (!id || byId.has(id)) continue;
    const p = JH.parts(a);
    const title = JH.cleanTitle(p[0]);
    const compLine = p.find((t) => t.includes(" · ")) || "";
    const [companyName, location] = compLine.split(" · ").map((s) => s.trim());
    const status = p.find((t) => /^(applied|interview|viewed)/i.test(t)) || "";
    if (!title || !companyName) continue;
    byId.set(id, { title, companyName, location, status, id });
  }

  const items = [];
  for (const j of byId.values()) {
    const base = { companyName: j.companyName, roleTitle: j.title, url: `https://www.linkedin.com/jobs/view/${j.id}/`, externalId: j.id };
    items.push({ ...base, kind: "applied", occurredAt: /applied/i.test(j.status) ? JH.relativeToIso(j.status) : null });
    if (stage === "interview") items.push({ ...base, kind: "interview", summary: "In the Interview stage of your LinkedIn Job tracker" });
  }
  await JH.send({ type: "portal", portal, items, note: `stage=${stage}` });
})();
