// Helpers shared by the portal readers. Page layouts change; readers rely on URLs and visible text order,
// never on LinkedIn's obfuscated class names.

window.JH = {
  sleep: (ms) => new Promise((r) => setTimeout(r, ms)),

  /** Wait until `fn()` returns a truthy value or time runs out. */
  async waitFor(fn, timeout = 15000) {
    const end = Date.now() + timeout;
    while (Date.now() < end) {
      const v = fn();
      if (v) return v;
      await JH.sleep(500);
    }
    return null;
  },

  /** Visible text pieces of an element, in order (each text node separately). */
  parts(el) {
    const out = [];
    const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    let n;
    while ((n = w.nextNode())) {
      const t = n.textContent.replace(/\s+/g, " ").trim();
      if (t) out.push(t);
    }
    return out;
  },

  /** Climb from a link to the smallest ancestor that holds at least `min` text pieces. */
  cardOf(a, min = 3) {
    let el = a;
    for (let i = 0; i < 6 && el.parentElement && JH.parts(el).length < min; i++) el = el.parentElement;
    return el;
  },

  /** "(Verified job)" duplicates and other badges are not part of the title. */
  cleanTitle: (t) => (t || "").replace(/\s*\(Verified job\)\s*$/i, "").trim(),

  /** LinkedIn job id from /jobs/view/<id> or ?currentJobId=<id> */
  jobId: (href) => ((href || "").match(/(?:\/jobs\/view\/|currentJobId=)(\d+)/) || [])[1] || null,

  /** "3d ago" / "2 weeks ago" / "Applied 5h ago" / trailing "9h" -> ISO date (approximate). */
  relativeToIso(text) {
    const m = (text || "").match(/(\d+)\s*(mo|months?|m|min|minutes?|h|hr|hours?|d|days?|w|wk|weeks?|y|yr|years?)\b/i);
    if (!m) return null;
    const n = Number(m[1]);
    const u = m[2].toLowerCase();
    const ms = u.startsWith("mo") ? 30 * 864e5 : u.startsWith("mi") || u === "m" ? 6e4 : u.startsWith("h") ? 36e5 : u.startsWith("d") ? 864e5 : u.startsWith("w") ? 7 * 864e5 : 365 * 864e5;
    return new Date(Date.now() - n * ms).toISOString();
  },

  send(message) {
    return new Promise((resolve) => chrome.runtime.sendMessage(message, resolve));
  },

  /**
   * Scroll to the end so lazy lists load. LinkedIn (2026-12) scrolls inside a panel, not the window,
   * so every scrollable container is scrolled too. Stops early once nothing new loads.
   */
  async scrollToBottom(times = 6, area = "main") {
    const scrollers = () => [document.scrollingElement, ...document.querySelectorAll(`${area}, ${area} *`)]
      .filter((e) => e && e.scrollHeight > e.clientHeight + 50 && (e === document.scrollingElement || /auto|scroll/.test(getComputedStyle(e).overflowY)));
    let lastSize = -1, still = 0;
    for (let i = 0; i < times && still < 2; i++) {
      const list = scrollers();
      for (const e of list) e.scrollTop = e.scrollHeight;
      await JH.sleep(1500);
      const size = list.reduce((s, e) => s + e.scrollHeight, 0) + document.querySelectorAll("a").length;
      still = size === lastSize ? still + 1 : 0;
      lastSize = size;
    }
    for (const e of scrollers()) e.scrollTop = 0;
  },
};
