// LinkedIn connections → Contacts by Company (for "You know N people here" + Referral Requests).
// Reads name + headline; the Company is taken from "Title at Company" headlines.
(async () => {
  const ok = await JH.waitFor(() => document.querySelector('a[href*="/in/"]'));
  if (!ok) return JH.send({ type: "connections", items: [] });
  await JH.scrollToBottom(10);
  const seen = new Set();
  const items = [];
  for (const a of document.querySelectorAll('a[href*="/in/"]')) {
    const url = a.href.split("?")[0];
    if (seen.has(url)) continue;
    const card = a.closest("li") || a.parentElement?.parentElement;
    if (!card) continue;
    const lines = JH.lines(card).filter((l) => !/^(message|connected|remove connection|·)$/i.test(l) && !/^connected on/i.test(l));
    const name = lines[0];
    const headline = lines.find((l, i) => i > 0 && / at | @ /i.test(l)) || lines[1] || "";
    const m = headline.match(/^(.*?)\s+(?:at|@)\s+(.+?)(?:\s*[|·,].*)?$/i);
    if (!name || name.length > 80) continue;
    seen.add(url);
    items.push({ name, title: m ? m[1].trim() : headline || null, company: m ? m[2].trim() : null, linkedinUrl: url });
  }
  await JH.send({ type: "connections", items });
})();
