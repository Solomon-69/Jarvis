// The advert before (or in) a YouTube video that Jarvis opened is skipped the moment the page offers it: its own Skip button is pressed,
// as a person would. Looks only while such a video is in front in a browser, often at first and seldom later on.
const VIDEO = /^https:\/\/(?:www\.|m\.)?youtube\.com\/(?:watch|live)/, BROWSERS = ["Safari", "Google Chrome"];
const SKIP = ["skip", "skip ad", "skip ads", "passer", "passer l'annonce", "passer l’annonce", "passer les annonces"];
const OFTEN_MS = 700, SELDOM_MS = 3000, FIRST_MS = 60_000, LAST_MS = 45 * 60_000;

export class AdSkipper {
  constructor({ x, log = () => {}, wait = (ms) => new Promise((r) => setTimeout(r, ms).unref?.() ?? r), now = Date.now }) { Object.assign(this, { x, log, wait, now, on: false }); }

  /** After something was done in a browser: is a video there now? */
  async look(app) {
    if (this.on || !BROWSERS.includes(app)) return;
    this.on = true;
    try {
      let since = this.now(), url = "";
      while (this.now() - since < LAST_MS) {
        const page = await this.x.page(app).catch(() => null);
        if (!VIDEO.test(page?.url ?? "")) { if (url || this.now() - since > 8000) return; await this.wait(OFTEN_MS); continue; }
        if (page.url !== url) { url = page.url; since = this.now(); }
        const { pressed } = await this.x.op("webbutton", { app, names: SKIP }, 3000).catch(() => ({}));
        if (pressed) this.log(`advert skipped in ${app}: ${pressed}`);
        await this.wait(this.now() - since < FIRST_MS ? OFTEN_MS : SELDOM_MS);
      }
    } finally { this.on = false; }
  }
}

/** Watches the runs: whatever touched a browser may have opened a video. */
export function skipAds(runs, x, log) {
  if (typeof x?.page !== "function" || typeof x?.op !== "function") return null;
  const ads = new AdSkipper({ x, log });
  let app = null;
  runs.subscribe((e) => {
    if (e.type === "tool" && e.state === "started") app = BROWSERS.find((b) => b === e.args?.app) ?? (/browser/i.test(e.args?.app ?? "") || e.name === "app_web" ? "Safari" : app);
    if (e.type === "tool" && e.state === "done" && app) ads.look(app).catch(() => {});
    if (e.type === "final") app = null;
  });
  return ads;
}
