// Whose hands are on the Mac. Two things can get in each other's way: their clicks and keys, and a step that presses or types in the very app
// they are clicking or typing in. Only that step waits, until they let go. Everything else goes on: another app, a page, a menu, a window, and
// any step while they only move the pointer or scroll (Jarvis has a pointer of its own). Before 26 Dec 2026 every step waited for any touch:
// "open this page" took 25 and 49 seconds because a hand lay on the trackpad. The app watches the input (Hands.swift: only events that come
// from hardware, never the agent's own) while a task runs and reports it on POST /hands, once a second for as long as it lasts.
const STALE_MS = 3000; // no word from the app for this long: it has gone, and nothing is held
const APART_MS = 60000; // how long an app the person went to themselves stays theirs

export class Hands {
  constructor({ now = Date.now } = {}) { this.now = now; this.at = 0; this.on = false; this.waiting = new Set(); this.theirs = null; this.left = 0; this.touches = 0; this.pressedAt = 0; this.until = 0; this.kind = "type"; this.front = []; this.work = null; this.touched = new Set(); this.frontAt = 0; this.unseen = null; }

  get busy() { return this.on && this.now() - this.at < STALE_MS && this.now() >= this.until; }

  /** They click or type, and do not only move the pointer or scroll. */
  get firm() { return this.busy && this.kind !== "move"; }

  /** Is `app` (a name or a bundle id) the one they click or type in? With no app named, any one could be. */
  holds(app) { return this.firm && (!app || !this.front.length || this.front.includes(String(app).toLowerCase())); }

  /** A small thing they asked for just now ("scroll up") is done at once, though their hand still rests on the trackpad. */
  grace(ms = 2500) { this.until = this.now() + ms; }

  /** The app's report. `kind`: "move", "click" or "type"; `front`: name and bundle id of the app they do it in; `app`: bundle id of the app in front when the person let go, if they went there themselves. */
  set({ on, app, kind = "type", front = [] } = {}) {
    if (on) { const was = this.on && this.kind !== "move" ? this.kind : null; this.kind = kind === "move" ? was ?? kind : kind; this.front = front.filter(Boolean).map((f) => String(f).toLowerCase()); if (this.kind !== "move") { this.pressedAt = this.now(); for (const f of this.front) this.touched.add(f); this.frontAt = this.now(); this.name = front[0]; } }
    // They work in an app of their own, also without having gone there just now: it once counted only when they changed the app, and Jarvis's browser came
    // up over the buttons they were pressing (29 Dec 2026). The app Jarvis works in is no app of their own.
    if (on && kind !== "move" && this.front.length && !this.front.includes(this.work)) { this.theirs = this.front.at(-1); this.left = this.now(); }
    if (on && !this.on) this.touches += 1;
    this.on = !!on; this.at = this.now();
    if (app) { this.theirs = String(app).toLowerCase(); this.left = this.now(); }
    if (!this.on) this.release();
  }

  /** The app they clicked or typed in last, for a while: what "this" is about. */
  get lately() { return this.name && this.now() - this.frontAt < 5 * APART_MS ? this.name : null; }

  release() { for (const f of [...this.waiting]) f(); this.waiting.clear(); }

  /** Resolves at once while nobody touches the Mac, else when they have let go; to the ms waited. Rejects when `signal` aborts. For a drawing and a click with the real pointer. */
  free(signal) { return this.wait(() => this.busy, signal); }

  /** The same for a step that presses or types in `app`: it waits only for clicks and keys in that app. */
  clear(app, signal) { return this.wait(() => this.holds(app), signal); }

  /** Before a window comes to the front: not in the middle of a word they type, but never for long. */
  async pause(most = 1500) { const from = this.now(); await this.wait(() => this.busy && this.kind === "type" && this.now() - from < most, undefined, 100); }

  async wait(held, signal, every = 1000) {
    if (!held()) return 0;
    const from = this.now();
    while (held()) {
      if (signal?.aborted) throw signal.reason instanceof Error ? signal.reason : new Error("aborted");
      await new Promise((ok) => {
        const done = () => { clearTimeout(t); signal?.removeEventListener("abort", done); this.waiting.delete(done); ok(); };
        const t = setTimeout(done, every);
        signal?.addEventListener("abort", done, { once: true });
        this.waiting.add(done);
      });
    }
    return this.now() - from;
  }

  /** The person went to an app of their own a moment ago, or wants a task done out of sight (`unseen`, agent/out-of-sight.js): the work goes on behind it. */
  get apart() { return !!this.unseen || this.firm || (!!this.theirs && this.now() - this.left < APART_MS); }

  /** A new request: whatever they did before it no longer counts. */
  fresh() { this.theirs = null; this.unseen = null; }
}

/** One Mac, one pair of hands. `work`: the app Jarvis works in now (agent/stage.js). */
export const hands = new Hands();

/** The arguments for macOS's `open`: while the person works in an app of their own, what Jarvis opens stays behind it. A word looked up in
 * Dictionary once came up over the buttons they were pressing (29 Dec 2026). */
export const openBehind = (args) => (hands.apart && !args.includes("-g") ? ["-g", ...args] : args);
