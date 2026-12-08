// Job Hunt Tracker — background service worker.
// It reads pages in your own logged-in browser and sends what it finds to YOUR dashboard. It never clicks, applies,
// submits or messages (ADR 0001). The pages it opens on its own: the daily sync pages, your job searches every 3 hours,
// and, slowly, the LinkedIn pages of jobs already on your dashboard that lack a posting date/description.
// On application forms it types your details in only when you press "Fill"; you submit, then it tracks the Application.

// Real page locations (checked 2026-12-07): LinkedIn moved "Applied jobs" into the Job tracker.
const SYNC_PAGES = {
  linkedin_applied: "https://www.linkedin.com/jobs-tracker/?stage=applied",
  linkedin_interview: "https://www.linkedin.com/jobs-tracker/?stage=interview",
  linkedin_notifications: "https://www.linkedin.com/notifications/?filter=jobs_all",
  linkedin_jobs: "https://www.linkedin.com/jobs/",
  mygreenhouse: "https://my.greenhouse.io/applications",
};
const CONNECTIONS_PAGE = "https://www.linkedin.com/mynetwork/invite-connect/connections/";

async function config() {
  return chrome.storage.local.get(["appUrl", "token", "lastSync", "lastConnectionsSync", "log"]);
}

async function api(path, body) {
  const { appUrl, token } = await config();
  if (!appUrl || !token) throw new Error("Not paired");
  const res = await fetch(`${appUrl}/api/extension/${path}`, {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
    body: JSON.stringify(body),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(json.error || `HTTP ${res.status}`);
  return json;
}

async function log(line) {
  const { log: prev = [] } = await config();
  await chrome.storage.local.set({ log: [`${new Date().toLocaleString()} — ${line}`, ...prev].slice(0, 20) });
}

// Tabs we opened for a background sync; closed once their content script reports.
const autoTabs = new Set();

async function openForSync(url) {
  const tab = await chrome.tabs.create({ url, active: false });
  autoTabs.add(tab.id);
  // Safety net: never leave a tab open longer than 90s.
  setTimeout(() => { if (autoTabs.delete(tab.id)) chrome.tabs.remove(tab.id).catch(() => {}); }, 90_000);
}

async function syncAll({ includeConnections = false } = {}) {
  const { token } = await config();
  if (!token) return;
  for (const url of Object.values(SYNC_PAGES)) await openForSync(url);
  if (includeConnections) await openForSync(CONNECTIONS_PAGE);
  await queueMissingDetails();
  await chrome.storage.local.set({ lastSync: Date.now(), ...(includeConnections ? { lastConnectionsSync: Date.now() } : {}) });
}

// ---------- Job details: open a few known job pages a day, one at a time, so cards get "Posted X" ----------
const DETAIL_DAILY_CAP = 100;
const DETAIL_EVERY_MIN = 0.5; // one page per 30s (Chrome's shortest alarm)
const DETAIL_RETRY_MS = 7 * 86400_000; // a page we already tried isn't opened again for a week
const SEARCH_EVERY_MIN = 180; // your job searches (Settings → Search Profile), read every 3 hours

/** Queue your job-search pages; they're opened one at a time by the same 30s alarm, ahead of job details. */
async function queueSearches() {
  const { token } = await config();
  if (!token) return;
  const { urls = [] } = await api("search-pages", {}).catch(() => ({}));
  if (!urls.length) return;
  const { searchQueue = [] } = await chrome.storage.local.get("searchQueue");
  await chrome.storage.local.set({ searchQueue: [...new Set([...searchQueue, ...urls])] });
  chrome.alarms.create("job-details", { periodInMinutes: DETAIL_EVERY_MIN, delayInMinutes: DETAIL_EVERY_MIN });
  await log(`job searches: reading ${urls.length} search page(s), one every 30s`);
}

async function queueMissingDetails() {
  const { token } = await config();
  if (!token) return;
  const { items = [] } = await api("missing-details", {}).catch(() => ({}));
  const { detailTried = {}, detailQueue = [] } = await chrome.storage.local.get(["detailTried", "detailQueue"]);
  const now = Date.now();
  for (const k of Object.keys(detailTried)) if (now - detailTried[k] > DETAIL_RETRY_MS) delete detailTried[k];
  const queue = [...new Set([...detailQueue, ...items.map((i) => i.externalId).filter((id) => !detailTried[id])])];
  await chrome.storage.local.set({ detailQueue: queue, detailTried });
  if (queue.length) {
    chrome.alarms.create("job-details", { periodInMinutes: DETAIL_EVERY_MIN, delayInMinutes: DETAIL_EVERY_MIN });
    await log(`job details: ${queue.length} job page(s) to read, one every 30s (max ${DETAIL_DAILY_CAP}/day)`);
  }
}

async function openNextDetail() {
  const { searchQueue = [] } = await chrome.storage.local.get("searchQueue");
  if (searchQueue.length) {
    const [url, ...rest] = searchQueue;
    await chrome.storage.local.set({ searchQueue: rest });
    return openForSync(url);
  }
  const today = new Date().toDateString();
  const { detailQueue = [], detailTried = {}, detailDay, detailCount = 0 } = await chrome.storage.local.get(["detailQueue", "detailTried", "detailDay", "detailCount"]);
  const count = detailDay === today ? detailCount : 0;
  if (!detailQueue.length || count >= DETAIL_DAILY_CAP) return chrome.alarms.clear("job-details");
  const [id, ...rest] = detailQueue;
  detailTried[id] = Date.now();
  await chrome.storage.local.set({ detailQueue: rest, detailTried, detailDay: today, detailCount: count + 1 });
  await openForSync(`https://www.linkedin.com/jobs/view/${id}/`);
}

function scheduleAlarms() {
  chrome.alarms.create("daily-sync", { periodInMinutes: 24 * 60, delayInMinutes: 5 });
  chrome.alarms.create("job-searches", { periodInMinutes: SEARCH_EVERY_MIN, delayInMinutes: 2 });
}
chrome.runtime.onInstalled.addListener(scheduleAlarms);
chrome.runtime.onStartup.addListener(scheduleAlarms);

chrome.alarms.onAlarm.addListener(async (a) => {
  if (a.name === "job-details") return openNextDetail();
  if (a.name === "job-searches") return queueSearches();
  if (a.name !== "daily-sync") return;
  const { lastConnectionsSync = 0 } = await config();
  await syncAll({ includeConnections: Date.now() - lastConnectionsSync > 7 * 86400_000 }); // connections weekly
});

chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  (async () => {
    try {
      const label = `${msg.portal ?? msg.type}${msg.note ? ` (${msg.note})` : ""}`;
      if (msg.type === "portal") {
        if (!msg.items.length) { await log(`${label}: nothing new on page`); return reply({ ok: true, recorded: 0 }); }
        const r = await api("portal", { portal: msg.portal, items: msg.items });
        await log(`${label}: ${msg.items.length} seen, ${r.recorded} new`);
        reply({ ok: true, ...r });
      } else if (msg.type === "jobs") {
        const what = msg.source === "greenhouse" ? "MyGreenhouse search" : msg.label === "search" ? "LinkedIn search" : msg.label === "collection" ? "LinkedIn collection" : "recommended jobs";
        if (!msg.items.length) { await log(`${what}: none found on page`); return reply({ ok: true }); }
        const r = await api("jobs", { source: msg.source ?? "linkedin", items: msg.items });
        await log(`${what}: ${msg.items.length} seen, ${r.added} new${r.hot ? `, ${r.hot} hot match alert(s)` : ""}`);
        reply({ ok: true, ...r });
        await queueMissingDetails();
      } else if (msg.type === "job-detail") {
        const r = await api("job-detail", msg.job);
        await log(`job page: ${msg.job.companyName} · ${msg.job.title}${msg.job.closed ? " — closed, hidden" : ""}${msg.job.applicants != null ? ` · ${msg.job.applicants} applicants` : ""}${r.created ? " (new)" : ""}`);
        reply({ ok: true, ...r });
      } else if (msg.type === "connections") {
        const r = await api("connections", { items: msg.items });
        await log(`connections: ${msg.items.length} seen, ${r.added} new`);
        reply({ ok: true, ...r });
      } else if (msg.type === "track") {
        const r = await api("track", msg.job);
        if (msg.job.detected) await log(`application submitted: ${msg.job.companyName} · ${msg.job.title} — tracked`);
        reply({ ok: true, ...r });
      } else if (msg.type === "apply-kit") {
        reply({ ok: true, ...(await api("apply-kit", msg.job)) });
      } else if (msg.type === "sync-now") {
        await syncAll({ includeConnections: !!msg.connections });
        reply({ ok: true });
      } else if (msg.type === "pair") {
        const res = await fetch(`${msg.appUrl}/api/extension/pair`, {
          method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ code: msg.code, label: "Chrome" }),
        });
        const json = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(json.error || `HTTP ${res.status}`);
        await chrome.storage.local.set({ appUrl: msg.appUrl, token: json.token });
        reply({ ok: true });
      } else {
        reply({ ok: false, error: "unknown message" });
      }
    } catch (e) {
      await log(`error: ${e.message}`);
      reply({ ok: false, error: e.message });
    } finally {
      // keepTab: the page will send a second message (e.g. notifications sends jobs, then signals).
      if (sender.tab && !msg.keepTab && autoTabs.delete(sender.tab.id)) chrome.tabs.remove(sender.tab.id).catch(() => {});
    }
  })();
  return true; // async reply
});
