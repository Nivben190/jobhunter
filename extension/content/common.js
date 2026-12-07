// Helpers shared by the portal readers. Page layouts change; every reader is defensive and
// prefers visible text over class names, which LinkedIn obfuscates.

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

  lines(el) {
    return (el.innerText || "").split("\n").map((s) => s.trim()).filter(Boolean);
  },

  /** "3d ago" / "2 weeks ago" / "Applied 5h ago" -> ISO date (approximate). */
  relativeToIso(text) {
    const m = (text || "").match(/(\d+)\s*(m|min|h|hr|d|day|w|wk|week|mo|month|y|yr|year)s?\b/i);
    if (!m) return null;
    const n = Number(m[1]);
    const unit = m[2].toLowerCase();
    const ms = unit.startsWith("mo") ? 30 * 864e5 : unit.startsWith("m") ? 6e4 : unit.startsWith("h") ? 36e5 : unit.startsWith("d") ? 864e5 : unit.startsWith("w") ? 7 * 864e5 : 365 * 864e5;
    return new Date(Date.now() - n * ms).toISOString();
  },

  send(message) {
    return new Promise((resolve) => chrome.runtime.sendMessage(message, resolve));
  },

  async scrollToBottom(times = 6) {
    for (let i = 0; i < times; i++) {
      window.scrollTo(0, document.body.scrollHeight);
      await JH.sleep(1200);
    }
    window.scrollTo(0, 0);
  },
};
