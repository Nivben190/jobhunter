// MyGreenhouse (/applications). Left list = links to /applications/<id>, pieces: [logo letter?, title, company, "Applied · 7 hours ago"].
// Tabs "Active (n)" / "Inactive (n)". Inactive without a rejection email = silent rejection (CONTEXT.md: Applicant Portal).
(async () => {
  if (!location.pathname.startsWith("/applications")) {
    if (location.pathname === "/" || location.pathname.startsWith("/dashboard")) location.href = "https://my.greenhouse.io/applications";
    return;
  }
  const portal = "mygreenhouse";
  const ok = await JH.waitFor(() => document.querySelector('a[href^="/applications/"]') || /Active \(0\)/.test(document.body.innerText), 15000);
  if (!ok) return JH.send({ type: "portal", portal, items: [] });

  const read = () => {
    const out = new Map();
    for (const a of document.querySelectorAll('a[href^="/applications/"]')) {
      const p = JH.parts(a).filter((t) => t.length > 1); // drop the single-letter logo placeholder
      const applied = p.find((t) => /^applied/i.test(t)) || "";
      const [roleTitle, companyName] = p.filter((t) => t !== applied);
      if (roleTitle && companyName) out.set(a.getAttribute("href"), { roleTitle, companyName, applied, url: `https://my.greenhouse.io${a.getAttribute("href")}` });
    }
    return [...out.values()];
  };
  const tab = (name) => [...document.querySelectorAll("button, [role=tab], a")].find((b) => new RegExp(`^${name}\\s*\\(\\d+\\)`, "i").test(b.innerText.trim()));
  const count = (name) => Number((tab(name)?.innerText.match(/\((\d+)\)/) || [])[1] || 0);

  const items = [];
  const active = read();
  for (const x of active) items.push({ companyName: x.companyName, roleTitle: x.roleTitle, url: x.url, kind: "applied", occurredAt: JH.relativeToIso(x.applied) });

  if (count("Inactive") > 0) {
    tab("Inactive").click(); // switches the list view only; changes nothing on your account
    await JH.sleep(2500);
    for (const x of read()) {
      items.push({ companyName: x.companyName, roleTitle: x.roleTitle, url: x.url, kind: "applied", occurredAt: JH.relativeToIso(x.applied) });
      items.push({ companyName: x.companyName, roleTitle: x.roleTitle, url: x.url, kind: "rejected", summary: "Marked inactive in MyGreenhouse (silent rejection)" });
    }
  }
  await JH.send({ type: "portal", portal, items });
})();
