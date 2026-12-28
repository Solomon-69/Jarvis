// The windows of what is being worked on (native Tidy.swift; the user's words of 26 Dec 2026, part 3): from the menu bar to the Dock and from wall to
// wall, or two beside each other when they ask for it or something goes from one to the other. It runs beside the task: a window is placed once, as it
// comes, in one step, and no step waits for it; after that it stays where it is for the whole task. One that fits already, one they moved
// themselves, a full screen, a box and a window of a fixed size are left alone. Off with agent.tidy: false.
import { hands } from "../hands.js";
import { heardText } from "../rules/index.js";
import { limitOf } from "./app-limit.js";
import { clearStageOf } from "./clear-stage.js";

const LOOK_MS = 90, COMES_MS = 5000, NO_WINDOW_MS = 900, REST_MS = 3 * 60_000, TRAIL = 6;
const OWN = /^(?:jarvis|com\.solomon\.macpilot|browser)$/i;
/** Two apps are to be seen at the same time. */
const BESIDE = /\b(?:side by side|next to|beside|alongside|split ?(?:screen|view)|compare|both (?:on|at once|at the same time|visible)|together|c[ôo]te [àa] c[ôo]te|[àa] c[ôo]t[ée] de|compar\w*|al lado de|junto a)\b/i;
const BOTH = /\b(?:both|them|these two|the two|together|les deux|los dos|ambos)\b/i;
/** Something goes from one to the other. */
const CARRIES = /\b(?:copy|copies|move|drag|transfer|paste|put|bring|write|note|add|type|import|sum\w*|using|based on|from|copie\w*|mets|pon|copia)\b/i;
/** The person says where a window goes: whoever does that places it, and nobody before. */
const PLACED = /\b(?:(?:on|to|in|onto) the (?:left|right|centre|center|middle)|fill(?:s|ing)? (?:up )?(?:the|my) screen|left (?:half|side)|right (?:half|side)|side by side|[àa] gauche|[àa] droite|izquierda|derecha)\b/i;
/** Said about both in one breath, with a direction: out of the one, into the other. */
const FLOWS = /\b(?:from|into|to|onto|using|based on|with what|depuis|dans|vers|desde|hacia)\b/i, BREATHS = /[.;!?\n]+|,?\s+(?:and )?(?:then|after that|afterwards|next)\b,?|,\s+(?:and )?(?:open|close|go to|launch|start)\b/i;
const flows = (words, a, b) => low(words).split(BREATHS).some((s) => s && s.includes(low(a)) && s.includes(low(b)) && CARRIES.test(s) && FLOWS.test(s));
const HERE = /\b(?:this|these|here|what(?:'s| is) on (?:the|my) screen|ceci|cette|esto|esta)\b/i;

const low = (s) => String(s ?? "").toLowerCase();
const same = (a, b) => low(a) === low(b);
const setOf = (apps) => apps.map(low).sort().join("|");

/** The apps to be seen now, the one on the left first. `trail`: the apps of this task in the order it went to them, `app` the last; `seen`: the ones shown until now. */
export function chosen({ app, trail, seen, words = "", front = null }) {
  const others = [...new Set(trail.map(low))].filter((a) => a !== low(app)).map((a) => trail.find((t) => same(t, a))), before = others.at(-1) ?? null;
  if (seen.length > 1 && seen.some((s) => same(s, app))) return seen; // the pair stays as it is
  const named = others.filter((o) => low(words).includes(low(o))), source = named.findLast((o) => flows(words, o, app));
  const beside = BESIDE.test(words), spoken = (a) => low(words).indexOf(low(a));
  if (beside && !named.length && !BOTH.test(words)) return HERE.test(words) && front && !same(front, app) ? [front, app] : []; // the one beside it is still to come: both are placed then, once
  if (beside && named.length) return [named.at(-1), app].sort((a, b) => spoken(a) - spoken(b)); // left to right as they were named
  const partner = beside ? before ?? front : source ?? (HERE.test(words) && CARRIES.test(words) && front ? front : null);
  if (!partner || same(partner, app)) return [app];
  const at = seen.findIndex((s) => same(s, partner)); // who was there keeps its side
  return at === 1 ? [app, partner] : [partner, app];
}

export class Tidy {
  /** `op(name, args)`: the helper. `limit`: the limit on open apps (app-limit.js). */
  constructor({ op, now = Date.now, wait = (ms) => new Promise((r) => setTimeout(r, ms)), log = () => {}, limit = null, front = () => null, fill = async () => {}, clear = async () => false }) { Object.assign(this, { op, now, wait, log, limit, front, fill, clear }); this.fresh(); this.at = 0; this.last = Promise.resolve(); }

  fresh() { this.sets = new Set(); this.apps = []; this.trail = []; this.placed = {}; this.alone = new Set(); }

  /** The task works in `app` now. Never waited for by the task; the promise is for tests. */
  opened(app, words = heardText()) {
    const name = String(app ?? "").trim(), key = low(name);
    if (!name || OWN.test(name)) return this.last;
    void this.clear(name, words); // what the task does not need goes out of the way (clear-stage.js)
    if (this.now() - this.at > REST_MS) this.fresh();
    this.at = this.now();
    if (!same(this.trail.at(-1), name)) this.trail = [...this.trail, this.trail.find((t) => same(t, name)) ?? name].slice(-TRAIL);
    this.limit?.used(name);
    if (this.alone.has(key) || PLACED.test(words)) return this.last;
    const mine = this.trail.at(-1), apps = chosen({ app: mine, trail: this.trail, seen: this.apps, words, front: this.front() }).filter((a) => same(a, mine) || !this.alone.has(low(a)));
    if (!apps.length) return this.last;
    if (apps.length === this.apps.length && apps.every((a, i) => same(a, this.apps[i]) && this.placed[this.apps[i]])) return this.last;
    this.apps = apps;
    const stands = apps.length === 1 ? this.placed[mine] : this.sets.has(setOf(apps)); // two that were placed beside each other still are
    if (stands) return void this.limit?.keep(apps, [mine]).catch((e) => this.log(`apps: ${e.message}`)) ?? this.last; // it stands where it was put
    return (this.last = this.last.then(() => this.place(mine, apps)).catch((e) => this.log(`windows: ${e.message}`)));
  }

  /** At the end of a task that put windows beside each other: they are put there once more when another window was opened over them since. */
  async again(from = 0) {
    const p = this.paired;
    if (!p || p.at < from || same(this.trail.at(-1), p.apps.at(-1)) && this.trail.slice(-p.apps.length).every((a) => p.apps.some((b) => same(a, b)))) return null;
    this.paired = null;
    this.log(`windows: ${p.apps.join(" and ")} are put beside each other again`);
    return this.pair(...p.apps);
  }

  /** "Put Notes and Safari side by side", from left to right: all at once, also when they overlap a little. Resolves to { ok, overlap }. */
  async pair(...apps) {
    Object.assign(this, { at: this.now(), apps, trail: [...this.trail, ...apps].slice(-TRAIL), paired: { apps, at: this.now() } });
    for (const a of apps) { this.alone.delete(low(a)); delete this.placed[a]; this.limit?.used(a); }
    await this.last.catch(() => {});
    let r = null, asked = false;
    for (const from = this.now(), end = this.now() + COMES_MS; this.now() < end; await this.wait(LOOK_MS)) {
      r = await this.op("tidy", { apps, placed: {}, newest: apps.at(-1), force: true });
      if (Object.values(r?.left ?? {}).every((w) => !/^(?:none|closed|slow|a box)$/.test(w))) break;
      if (!asked && this.now() - from > NO_WINDOW_MS) { asked = true; for (const [a, w] of Object.entries(r.left)) if (/^(?:none|a box)$/.test(w)) await this.fill(a); } // an open app without any window gets one
    }
    this.placed = { ...(r?.placed ?? {}) };
    this.log(`windows: ${apps.join(", ")} side by side${r?.overlap ? ", overlapping" : ""}`);
    return { left: r?.left ?? {}, overlap: !!r?.overlap };
  }

  /** Two windows were placed by their names (native-tools/two-windows.js): they stay as they are. `placed`: app -> its place. */
  stand(placed) {
    const apps = Object.keys(placed);
    for (const a of apps) { this.alone.delete(low(a)); this.limit?.used(a); }
    Object.assign(this, { at: this.now(), apps, trail: [...this.trail, ...apps].slice(-TRAIL), placed: { ...placed } });
    if (apps.length > 1) this.sets.add(setOf(apps));
  }

  async place(newest, apps) {
    const gone = /^(?:none|closed)$/, not = /^(?:none|closed|slow)$/, order = [...apps].sort((a, b) => Number(same(a, newest)) - Number(same(b, newest)));
    for (const end = this.now() + COMES_MS; ; await this.wait(LOOK_MS)) {
      if (this.apps !== apps) return; // the task is in another app already: that one is placed next
      // The helper puts them left to right as they are named here, and only the last alone when they do not fit.
      const r = await this.op("tidy", { apps, placed: this.placed, newest }), left = r?.left ?? {};
      this.placed = { ...this.placed, ...(r?.placed ?? {}) };
      for (const a of r?.young ?? []) this.limit?.ours(a);
      for (const [app, why] of Object.entries(left)) if (!not.test(why) && why !== "a box") { this.alone.add(low(app)); delete this.placed[app]; }
      const why = left[newest] ?? "";
      if (r?.placed?.[newest] || !not.test(why)) {
        if (r?.alone || left[newest]) this.apps = left[newest] ? [] : [newest];
        else if (apps.length > 1) this.sets.add(setOf(apps));
        this.log(`windows: ${Object.keys(r?.placed ?? {}).join(", ") || "none"} placed${r?.alone ? " (no room for two)" : ""}${Object.keys(left).length ? `; left alone: ${Object.entries(left).map(([a, w]) => `${a} (${w})`).join(", ")}` : ""}`);
        return void this.limit?.keep(this.apps.length ? this.apps : [newest], order).catch((e) => this.log(`apps: ${e.message}`));
      }
      if (this.now() > end) { if (gone.test(why)) this.apps = this.apps.filter((a) => !same(a, newest)); return; }
    }
  }
}

/** The one arranger of the service, or a stand-in that does nothing: off, not a Mac, or no helper (tests). */
export function tidyOf(rt) {
  if (!rt) return { opened: () => {} };
  const may = process.platform === "darwin" && rt.cfg?.agent?.tidy !== false && typeof rt.executor?.op === "function";
  return (rt.tidy ??= may ? new Tidy({ op: (op, args) => rt.executor.op(op, args, 3000), log: (s) => rt.log?.(s), limit: limitOf(rt), front: () => hands.lately, fill: (app) => rt.executor.key?.(app, "cmd+n"), clear: (app, words) => clearStageOf(rt).for(app, words) }) : { opened: (app) => void clearStageOf(rt).for(app, heardText()), pair: null });
}
