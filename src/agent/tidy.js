// Keeps the windows of what is being worked on beside each other, with the same gap all round (native Tidy.swift). It runs beside the
// task: a window is placed as it comes, in one step, and no step waits for it. One set of windows lasts as long as the person goes on; an
// app they moved themselves, a full screen, a box and a window of a fixed size are left alone. Off with agent.tidy: false.
const LOOK_MS = 90, COMES_MS = 5000, REST_MS = 3 * 60_000, MOST = 4;
const OWN = /^(?:jarvis|com\.solomon\.macpilot|browser)$/i;

export class Tidy {
  /** `op(name, args)`: the helper. */
  constructor({ op, now = Date.now, wait = (ms) => new Promise((r) => setTimeout(r, ms)), log = () => {} }) { Object.assign(this, { op, now, wait, log }); this.fresh(); this.at = 0; this.last = Promise.resolve(); }

  fresh() { this.apps = []; this.placed = {}; this.alone = new Set(); }

  /** The task works in `app` now. Never waited for by the task; the promise is for tests. */
  opened(app) {
    const name = String(app ?? "").trim(), key = name.toLowerCase();
    if (!name || OWN.test(name)) return this.last;
    if (this.now() - this.at > REST_MS) this.fresh();
    this.at = this.now();
    if (this.alone.has(key) || (this.apps.at(-1)?.toLowerCase() === key && this.placed[this.apps.at(-1)])) return this.last;
    const has = this.apps.find((a) => a.toLowerCase() === key), mine = has ?? name;
    if (!has) this.apps = [...this.apps, name].slice(-MOST);
    return (this.last = this.last.then(() => this.place(mine)).catch((e) => this.log(`windows: ${e.message}`)));
  }

  async place(newest) {
    for (const end = this.now() + COMES_MS; ; await this.wait(LOOK_MS)) {
      const r = await this.op("tidy", { apps: this.apps, placed: this.placed }), left = r?.left ?? {};
      this.placed = { ...(r?.placed ?? {}) };
      for (const [app, why] of Object.entries(left)) if (why === "slow") continue; else if (app !== newest || !/^(?:none|closed)$/.test(why)) { this.apps = this.apps.filter((a) => a !== app); if (!/^(?:none|closed)$/.test(why)) this.alone.add(app.toLowerCase()); }
      if (this.placed[newest] || !/^(?:none|closed|slow)$/.test(left[newest] ?? "")) return this.log(`windows: ${Object.keys(this.placed).join(", ") || "none"} placed${Object.keys(left).length ? `; left alone: ${Object.entries(left).map(([a, w]) => `${a} (${w})`).join(", ")}` : ""}`);
      if (this.now() > end) { this.apps = this.apps.filter((a) => a !== newest); return; }
    }
  }
}

/** The one arranger of the service, or a stand-in that does nothing: off, not a Mac, or no helper (tests). */
export function tidyOf(rt) {
  if (!rt) return { opened: () => {} };
  const may = process.platform === "darwin" && rt.cfg?.agent?.tidy !== false && typeof rt.executor?.op === "function";
  return (rt.tidy ??= may ? new Tidy({ op: (op, args) => rt.executor.op(op, args, 3000), log: (s) => rt.log?.(s) }) : { opened: () => {} });
}
