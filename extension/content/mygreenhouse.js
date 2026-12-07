// MyGreenhouse dashboard: lists every application made through Greenhouse with an Active / Inactive state.
// "Inactive" without a rejection email is a silent rejection (CONTEXT.md: Applicant Portal).
(async () => {
  const ready = await JH.waitFor(() => /active|inactive|applied/i.test(document.body.innerText) && document.querySelectorAll("a, li, article").length > 5);
  if (!ready) return JH.send({ type: "portal", portal: "mygreenhouse", items: [] });
  await JH.sleep(1500);
  await JH.scrollToBottom(3);

  const items = [];
  const seen = new Set();
  // Cards: the smallest elements that contain both a status word and an "Applied" date or job link.
  const candidates = [...document.querySelectorAll("li, article, [class*='card' i], [class*='application' i]")]
    .filter((el) => /\b(active|inactive)\b/i.test(el.innerText) && el.innerText.length < 600)
    .filter((el, _, all) => !all.some((o) => o !== el && el.contains(o)));
  for (const card of candidates) {
    const lines = JH.lines(card);
    const statusLine = lines.find((l) => /^(active|inactive)\b/i.test(l)) || lines.find((l) => /\b(active|inactive)\b/i.test(l)) || "";
    const content = lines.filter((l) => l !== statusLine && !/^applied|^submitted|view (job|application)|withdraw/i.test(l));
    const roleTitle = content[0];
    const companyName = content[1];
    if (!roleTitle || !companyName) continue;
    const key = `${companyName}|${roleTitle}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const appliedLine = lines.find((l) => /^(applied|submitted)/i.test(l)) || "";
    const appliedAt = Date.parse(appliedLine.replace(/^(applied|submitted)( on)?:?/i, "").trim());
    const link = card.querySelector("a[href]");
    const base = { companyName, roleTitle, url: link ? link.href : null };
    items.push({ ...base, kind: "applied", occurredAt: Number.isNaN(appliedAt) ? null : new Date(appliedAt).toISOString() });
    if (/inactive/i.test(statusLine)) items.push({ ...base, kind: "rejected" });
  }
  await JH.send({ type: "portal", portal: "mygreenhouse", items });
})();
