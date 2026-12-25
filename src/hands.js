// Whose hands are on the Mac. The person comes first: from the moment they move the mouse, scroll, click or type, no step presses,
// types, draws or brings a window up; it waits, and goes on by itself shortly after they let go (Solomon 2026-12-25). Thinking and
// reading go on meanwhile, so the next step is ready. The app watches the input (Hands.swift: only events that come from hardware,
// never the agent's own) while a task runs and reports it on POST /hands, once a second for as long as it lasts.
const STALE_MS = 3000; // no word from the app for this long: it has gone, and nothing is held
const APART_MS = 60000; // how long an app the person went to themselves stays theirs

export class Hands {
  constructor({ now = Date.now } = {}) { this.now = now; this.at = 0; this.on = false; this.waiting = new Set(); this.theirs = null; this.left = 0; this.touches = 0; this.until = 0; }

  get busy() { return this.on && this.now() - this.at < STALE_MS && this.now() >= this.until; }

  /** A small thing they asked for just now ("scroll up") is done at once, though their hand still rests on the trackpad. */
  grace(ms = 2500) { this.until = this.now() + ms; }

  /** The app's report. `app`: bundle id of the app in front when the person let go, if they went there themselves. */
  set({ on, app } = {}) {
    if (on && !this.on) this.touches += 1;
    this.on = !!on; this.at = this.now();
    if (app) { this.theirs = String(app).toLowerCase(); this.left = this.now(); }
    if (!this.on) this.release();
  }

  release() { for (const f of [...this.waiting]) f(); this.waiting.clear(); }

  /** Resolves at once while nobody touches the Mac, else when they have let go; to the ms waited. Rejects when `signal` aborts. */
  async free(signal) {
    if (!this.busy) return 0;
    const from = this.now();
    while (this.busy) {
      if (signal?.aborted) throw signal.reason instanceof Error ? signal.reason : new Error("aborted");
      await new Promise((ok) => {
        const done = () => { clearTimeout(t); signal?.removeEventListener("abort", done); this.waiting.delete(done); ok(); };
        const t = setTimeout(done, 1000);
        signal?.addEventListener("abort", done, { once: true });
        this.waiting.add(done);
      });
    }
    return this.now() - from;
  }

  /** The person went to an app of their own a moment ago: the work goes on behind it. */
  get apart() { return this.busy || (!!this.theirs && this.now() - this.left < APART_MS); }

  /** A new request: whatever they did before it no longer counts. */
  fresh() { this.theirs = null; }
}

/** One Mac, one pair of hands. */
export const hands = new Hands();
