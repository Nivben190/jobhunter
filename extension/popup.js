const $ = (id) => document.getElementById(id);
const msg = (text, cls = "") => { $("msg").textContent = text; $("msg").className = `msg ${cls}`; };
const send = (m) => new Promise((r) => chrome.runtime.sendMessage(m, r));

/** Runs inside the job page. Prefers schema.org JobPosting (used by Greenhouse, Lever, Ashby, Comeet, most career sites). */
function extractJob() {
  const clean = (s) => (s || "").replace(/\s+/g, " ").trim();
  const strip = (h) => { const d = document.createElement("div"); d.innerHTML = h || ""; return d.innerText.trim(); };
  const host = location.hostname;
  const source = host.includes("linkedin") ? "linkedin" : host.includes("greenhouse") ? "greenhouse" : host.includes("lever.co") ? "lever"
    : host.includes("ashbyhq") ? "ashby" : host.includes("comeet") ? "comeet" : "extension";

  for (const s of document.querySelectorAll('script[type="application/ld+json"]')) {
    try {
      const data = [].concat(JSON.parse(s.textContent)).flatMap((d) => d["@graph"] || [d]);
      const jp = data.find((d) => d["@type"] === "JobPosting");
      if (jp) {
        const loc = [].concat(jp.jobLocation || []).map((l) => l.address && [l.address.addressLocality, l.address.addressCountry?.name || l.address.addressCountry].filter(Boolean).join(", ")).filter(Boolean)[0];
        return { title: clean(jp.title), companyName: clean(jp.hiringOrganization?.name), location: loc || (jp.jobLocationType === "TELECOMMUTE" ? "Remote" : null),
          description: strip(jp.description).slice(0, 20000), url: location.href.split("#")[0], source };
      }
    } catch { /* ignore malformed JSON-LD */ }
  }
  if (source === "linkedin") {
    const title = clean(document.querySelector("h1")?.innerText);
    const company = clean(document.querySelector('a[href*="/company/"]')?.innerText || document.querySelector('[class*="company-name"]')?.innerText);
    const id = (location.href.match(/currentJobId=(\d+)|\/jobs\/view\/(\d+)/) || []).slice(1).find(Boolean);
    const desc = clean(document.querySelector("#job-details, [class*='jobs-description']")?.innerText);
    if (title && company) return { title, companyName: company, location: null, description: desc.slice(0, 20000), url: id ? `https://www.linkedin.com/jobs/view/${id}/` : location.href, source, externalId: id || null };
  }
  const og = (p) => document.querySelector(`meta[property="og:${p}"]`)?.content;
  const title = clean(document.querySelector("h1")?.innerText || og("title") || document.title);
  const company = clean(og("site_name") || host.replace(/^www\.|^careers\.|^jobs\./, "").split(".")[0]);
  return title ? { title, companyName: company, location: null, description: clean(document.querySelector("main")?.innerText).slice(0, 20000), url: location.href, source, guessed: true } : null;
}

async function init() {
  const { appUrl, token, log = [] } = await chrome.storage.local.get(["appUrl", "token", "log"]);
  if (!token) {
    $("pair").hidden = false;
    $("appUrl").value = appUrl || "http://localhost:3000";
    return;
  }
  $("paired").hidden = false;
  $("log").innerHTML = log.map((l) => `<li>${l.replace(/</g, "&lt;")}</li>`).join("") || "<li>Nothing yet</li>";

  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (tab?.url && appUrl && tab.url.startsWith(appUrl)) {
    $("jobInfo").textContent = "This is your dashboard. Open a job page to track it.";
    return;
  }
  let job = null;
  try {
    const [{ result }] = await chrome.scripting.executeScript({ target: { tabId: tab.id }, func: extractJob });
    job = result;
  } catch { /* chrome:// or restricted page */ }
  if (!job || !job.title || !job.companyName) {
    $("jobInfo").textContent = "No job found on this page.";
    return;
  }
  $("jobInfo").innerHTML = `<b></b><br><span></span>${job.guessed ? '<br><span class="err">Guessed from page — check it.</span>' : ""}`;
  $("jobInfo").querySelector("b").textContent = job.title;
  $("jobInfo").querySelector("span").textContent = `${job.companyName}${job.location ? ` · ${job.location}` : ""}`;
  $("saveBtn").disabled = $("appliedBtn").disabled = false;

  const track = async (applied) => {
    $("saveBtn").disabled = $("appliedBtn").disabled = true;
    const r = await send({ type: "track", job: { ...job, applied } });
    if (r?.ok) msg(applied ? "Tracked as Applied ✓" : "Saved to Jobs ✓", "ok");
    else { msg(r?.error || "Failed", "err"); $("saveBtn").disabled = $("appliedBtn").disabled = false; }
  };
  $("saveBtn").onclick = () => track(false);
  $("appliedBtn").onclick = () => track(true);
}

$("pairBtn").onclick = async () => {
  const appUrl = $("appUrl").value.trim().replace(/\/+$/, "");
  const code = $("code").value.trim();
  if (!appUrl || !code) return;
  // Custom domains need a host permission granted at pairing time.
  if (!/^http:\/\/localhost:3000$|\.vercel\.app$/.test(appUrl)) {
    const granted = await chrome.permissions.request({ origins: [`${appUrl}/*`] });
    if (!granted) return msg("Permission to reach your dashboard was declined", "err");
  }
  const r = await send({ type: "pair", appUrl, code });
  if (r?.ok) location.reload();
  else msg(r?.error || "Pairing failed", "err");
};

$("syncBtn").onclick = async () => { await send({ type: "sync-now" }); msg("Syncing in background tabs… (closes itself)", "ok"); };
$("connBtn").onclick = async () => { await send({ type: "sync-now", connections: true }); msg("Reading connections… (takes ~30s)", "ok"); };
$("unpair").onclick = async (e) => { e.preventDefault(); await chrome.storage.local.remove(["token"]); location.reload(); };
$("open").onclick = async (e) => { e.preventDefault(); const { appUrl } = await chrome.storage.local.get("appUrl"); chrome.tabs.create({ url: appUrl }); };

init();
