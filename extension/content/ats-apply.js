// Application forms on company careers boards (Greenhouse, Lever, Ashby, Workable, SmartRecruiters, Recruitee).
// ADR 0001: it never submits. A small panel offers "Fill": it types your contact details and this job's Apply Kit
// cover letter into empty fields. You review, attach your CV and press Submit yourself. When the page confirms the
// application went through, the job is tracked as an Application (shown in Activity, undoable).
(async () => {
  const HOST = location.hostname;
  const BOARD = /greenhouse\.io$/.test(HOST) ? "greenhouse" : /lever\.co$/.test(HOST) ? "lever" : /ashbyhq\.com$/.test(HOST) ? "ashby"
    : /workable\.com$/.test(HOST) ? "workable" : /smartrecruiters\.com$/.test(HOST) ? "smartrecruiters" : /recruitee\.com$/.test(HOST) ? "recruitee" : "extension";
  const PENDING_KEY = "jobhunt-pending-application";
  const CONFIRMED = /thank(s| you) for (applying|your application|your interest)|application (has been |was )?(submitted|received|sent)|we('ve| have) received your application|successfully (applied|submitted)/i;

  // ---------- What job is this? ----------
  const pretty = (slug) => (slug || "").replace(/[-_]+/g, " ").replace(/\b\w/g, (c) => c.toUpperCase()).trim();
  function jobOnPage() {
    const t = document.title.replace(/\s+/g, " ").trim();
    const og = document.querySelector('meta[property="og:title"]')?.content?.trim() || "";
    const h1 = document.querySelector("h1")?.textContent?.replace(/\s+/g, " ").trim() || "";
    const slug = location.pathname.split("/").filter(Boolean)[0];
    let title = "", companyName = "";
    let m;
    if ((m = t.match(/^Job Application for (.+?) at (.+)$/i))) [, title, companyName] = m; // Greenhouse
    else if ((m = (og || t).match(/^(.+?) @ (.+)$/))) [, title, companyName] = m; // Ashby
    else if (BOARD === "lever" && (m = t.match(/^(.+?) - (.+)$/))) [, companyName, title] = m; // Lever: "Company - Title"
    else if ((m = t.match(/^(.+?) (?:-|–|\|) (.+?)(?: (?:-|–|\|) .+)?$/))) [, title, companyName] = m;
    title = (title || h1 || og).trim();
    companyName = (companyName || (BOARD === "recruitee" ? pretty(HOST.split(".")[0]) : pretty(slug))).replace(/\s*(careers|jobs)$/i, "").trim();
    const description = (document.querySelector("#content, .job__description, [class*=description], main")?.innerText || "").slice(0, 20000);
    const url = location.href.replace(/\/(application|apply)\/?(\?.*)?$/i, "/").split("#")[0];
    return title && companyName ? { title: title.slice(0, 200), companyName: companyName.slice(0, 120), url, description, source: BOARD } : null;
  }

  let root = null; // the panel (shadow root), once shown
  function status(text) {
    const el = root?.getElementById("s");
    if (el) return void (el.textContent = text);
    const t = document.createElement("div"); // confirmation page: no panel, just a short note
    t.textContent = `Job Hunt — ${text}`;
    t.style.cssText = "position:fixed;right:16px;bottom:16px;z-index:2147483647;font:13px system-ui;background:#4f46e5;color:#fff;padding:10px 14px;border-radius:12px;box-shadow:0 8px 30px rgba(0,0,0,.2)";
    document.documentElement.appendChild(t);
    setTimeout(() => t.remove(), 8000);
  }

  // ---------- Confirmation after a submit (same page, or the next page load) ----------
  const pageText = () => document.body?.innerText || "";
  let watching = false;
  async function trackIfConfirmed(job, form = null) {
    if (watching) return false;
    watching = true;
    const textBefore = form && CONFIRMED.test(pageText()); // e.g. "thank you for your interest" in the job description
    const ok = await JH.waitFor(() =>
      /confirmation|thank/i.test(location.pathname)
      || (CONFIRMED.test(pageText()) && (!textBefore || (form && !document.contains(form)))), 20000);
    watching = false;
    if (!ok) return false;
    sessionStorage.removeItem(PENDING_KEY);
    const r = await JH.send({ type: "track", job: { ...job, applied: true, detected: true } });
    status(r?.ok ? `✓ Tracked: ${job.companyName} · ${job.title} is in your Applications` : `Couldn't track it: ${r?.error ?? "extension not paired"}`);
    return true;
  }
  const pending = JSON.parse(sessionStorage.getItem(PENDING_KEY) || "null");
  const hasForm = () => document.querySelector('form input[type="email"], form input[type="file"]');
  if (pending && Date.now() - pending.at < 10 * 60_000) {
    await JH.sleep(1500);
    if (!hasForm() && (await trackIfConfirmed(pending.job))) return; // a new page that isn't the form again = sent
  }

  const form = await JH.waitFor(() => [...document.querySelectorAll("form")].find((f) => f.querySelector('input[type="email"], input[type="file"], input[name*="email" i]')), 20000);
  if (!form) return;
  const job = jobOnPage();
  if (!job) return;

  // Remember the job the moment you submit, so the confirmation (here or on the next page) can be tracked.
  const armed = () => {
    sessionStorage.setItem(PENDING_KEY, JSON.stringify({ job, at: Date.now() }));
    trackIfConfirmed(job, form);
  };
  document.addEventListener("submit", armed, true);
  document.addEventListener("click", (e) => {
    const b = e.target.closest?.('button, input[type="submit"]');
    if (b && /submit|send application|apply now|^apply$/i.test((b.textContent || b.value || "").trim())) armed();
  }, true);

  // ---------- Panel ----------
  const host = document.createElement("div");
  host.style.cssText = "position:fixed;right:16px;bottom:16px;z-index:2147483647";
  root = host.attachShadow({ mode: "open" });
  root.innerHTML = `<style>
    .p{font:13px system-ui,sans-serif;background:#fff;color:#18181b;border:1px solid #e4e4e7;border-radius:14px;box-shadow:0 8px 30px rgba(0,0,0,.15);padding:12px;width:270px}
    .h{display:flex;align-items:center;gap:6px;font-weight:600;margin-bottom:6px}.x{margin-left:auto;cursor:pointer;color:#a1a1aa;border:0;background:none;font-size:16px}
    button.b{width:100%;border:0;border-radius:9px;padding:8px;margin-top:6px;cursor:pointer;font-weight:600}
    .pr{background:#4f46e5;color:#fff}.sc{background:#f4f4f5;color:#18181b}.s{color:#52525b;margin-top:6px;line-height:1.4}
  </style><div class="p"><div class="h">✦ Job Hunt<button class="x" title="Hide">×</button></div>
    <div class="s" id="s"></div>
    <button class="b pr" id="fill">Fill my details + cover letter</button>
    <button class="b sc" id="copy" hidden>Copy cover letter</button></div>`;
  document.documentElement.appendChild(host);
  const $ = (id) => root.getElementById(id);
  status(`${job.companyName} · ${job.title}`);
  root.querySelector(".x").onclick = () => host.remove();

  let coverLetter = "";
  $("copy").onclick = async () => { await navigator.clipboard.writeText(coverLetter); status("Cover letter copied — paste it where the form asks."); };
  $("fill").onclick = async () => {
    $("fill").disabled = true;
    status("Getting your details and writing the cover letter…");
    const r = await JH.send({ type: "apply-kit", job });
    $("fill").disabled = false;
    if (!r?.ok) return status(`Couldn't fill: ${r?.error ?? "pair the extension first"}`);
    coverLetter = r.kit?.coverLetter ?? "";
    const n = fill(form, r.applicant, coverLetter);
    $("copy").hidden = !coverLetter;
    status(`Filled ${n} field${n === 1 ? "" : "s"}.${r.kitError ? ` (${r.kitError})` : ""} Attach your CV, review everything, then press Submit — it's tracked automatically once sent.`);
  };

  // ---------- Filling (only empty fields; React/Vue-safe) ----------
  function labelOf(el) {
    const byFor = el.id ? document.querySelector(`label[for="${CSS.escape(el.id)}"]`)?.textContent : "";
    const wrap = el.closest("label, .field, .application-question, [class*=field], [class*=question]")?.querySelector("label, .application-label, legend")?.textContent;
    return [el.name, el.id, el.getAttribute("autocomplete"), el.placeholder, el.getAttribute("aria-label"), byFor, wrap].filter(Boolean).join(" ").toLowerCase();
  }
  function setValue(el, v) {
    const proto = el.tagName === "TEXTAREA" ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
    Object.getOwnPropertyDescriptor(proto, "value").set.call(el, v);
    el.dispatchEvent(new Event("input", { bubbles: true }));
    el.dispatchEvent(new Event("change", { bubbles: true }));
    el.style.outline = "2px solid #818cf8";
  }
  function fill(form, a, letter) {
    const rules = [
      [/first.?name|given.?name|fname/, a.firstName],
      [/last.?name|family.?name|surname|lname/, a.lastName],
      [/e-?mail/, a.email],
      [/phone|mobile|tel\b/, a.phone],
      [/linkedin/, a.linkedin],
      [/github/, a.github],
      [/website|portfolio|personal.?(site|url)|blog/, a.website],
      [/\bcity\b|current.?location|^location|\blocation\b/, a.city],
      [/full.?name|^name\b|\bname\b/, a.fullName],
    ];
    let n = 0;
    for (const el of form.querySelectorAll('input:not([type]), input[type="text"], input[type="email"], input[type="tel"], input[type="url"], textarea')) {
      if (el.value || el.disabled || el.readOnly || el.offsetParent === null) continue;
      const l = labelOf(el);
      if (el.tagName === "TEXTAREA") {
        if (letter && /cover.?letter|motivation|why .*(join|interested|apply)/.test(l)) { setValue(el, letter); n++; }
        continue;
      }
      if (/company|employer|school|university|referr|salary|title/.test(l)) continue;
      const rule = rules.find(([re, v]) => v && re.test(l));
      if (rule) { setValue(el, rule[1]); n++; }
    }
    return n;
  }
})();
