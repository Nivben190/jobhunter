// LinkedIn notifications: only job-hunt items are sent (application viewed / recruiter interest).
// Social notifications (likes, posts, birthdays) are ignored and never leave the browser.
(async () => {
  const list = await JH.waitFor(() => document.querySelector("main"));
  if (!list) return;
  await JH.sleep(2500);
  const items = [];
  for (const el of document.querySelectorAll("main article, main section > div > div")) {
    const text = (el.innerText || "").replace(/\s+/g, " ").trim();
    if (!text || text.length > 600) continue;
    let m = text.match(/(?:hiring team at|recruiter at|someone at)\s+(.+?)\s+(?:viewed|downloaded) your (?:application|resume)/i)
      || text.match(/your application (?:to|for) (.+?) (?:at|was viewed by) (.+?)(?:\.|$)/i);
    if (/viewed your application|downloaded your resume|application was viewed/i.test(text) && m) {
      const company = m.length === 3 ? m[2] : m[1];
      const role = m.length === 3 ? m[1] : null;
      items.push({ companyName: company.trim(), roleTitle: role, kind: "viewed", occurredAt: JH.relativeToIso(text), summary: text.slice(0, 160) });
      continue;
    }
    m = text.match(/^(.+?) (?:from|at) (.+?) (?:viewed your profile|is interested in you|wants to connect).*?(?:recruit|talent|hiring)/i);
    if (m) items.push({ companyName: m[2].trim(), roleTitle: null, kind: "recruiter_outreach", occurredAt: JH.relativeToIso(text), summary: text.slice(0, 160) });
  }
  await JH.send({ type: "portal", portal: "linkedin_notifications", items });
})();
