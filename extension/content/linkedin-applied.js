// LinkedIn → My Jobs → Applied. Each card: title link (/jobs/view/<id>), company, location, and a status line
// such as "Applied 3d ago", "Application viewed 1d ago", or "No longer accepting applications".
(async () => {
  if (!location.search.includes("cardType=APPLIED")) return;
  const links = await JH.waitFor(() => {
    const l = document.querySelectorAll('a[href*="/jobs/view/"]');
    return l.length ? l : null;
  });
  if (!links) return JH.send({ type: "portal", portal: "linkedin_applied", items: [] });
  await JH.scrollToBottom(3);

  const seen = new Set();
  const items = [];
  for (const a of document.querySelectorAll('a[href*="/jobs/view/"]')) {
    const id = (a.href.match(/\/jobs\/view\/(\d+)/) || [])[1];
    if (!id || seen.has(id)) continue;
    const card = a.closest("li") || a.closest('[data-chameleon-result-urn]') || a.parentElement?.parentElement;
    if (!card) continue;
    seen.add(id);
    const lines = JH.lines(card).filter((l) => !/^(verified|promoted|·)$/i.test(l));
    const title = (a.innerText || lines[0] || "").split("\n")[0].replace(/, Verified.*$/i, "").trim();
    const after = lines.slice(lines.indexOf(lines.find((l) => l.includes(title)) ?? lines[0]) + 1);
    const company = after.find((l) => l !== title && !/applied|viewed|ago|accepting|remote|hybrid|on-site/i.test(l));
    const status = lines.find((l) => /applied|viewed|resume downloaded|accepting/i.test(l)) || "";
    if (!title || !company) continue;
    const base = { companyName: company, roleTitle: title, url: `https://www.linkedin.com/jobs/view/${id}/`, externalId: id };
    items.push({ ...base, kind: "applied", occurredAt: /applied/i.test(status) ? JH.relativeToIso(status) : null });
    if (/viewed|resume downloaded/i.test(status)) items.push({ ...base, kind: "viewed", occurredAt: JH.relativeToIso(status), summary: status });
  }
  await JH.send({ type: "portal", portal: "linkedin_applied", items });
})();
