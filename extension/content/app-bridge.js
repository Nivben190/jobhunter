// Runs on your Job Hunt dashboard only. Lets the "Get latest jobs" button ask this extension to re-sync
// LinkedIn and MyGreenhouse. Accepts messages from the page's own origin and only for the paired app URL.
window.addEventListener("message", async (e) => {
  if (e.source !== window || e.origin !== location.origin || e.data?.type !== "JOBHUNT_SYNC_REQUEST") return;
  const { appUrl, token } = await chrome.storage.local.get(["appUrl", "token"]);
  if (!token || !appUrl || !location.href.startsWith(appUrl)) return;
  chrome.runtime.sendMessage({ type: "sync-now" });
});
