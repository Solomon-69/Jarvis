// Doing while they still speak: "turn the volume to 30 and open Notes and write to Anna …". As soon as the next part of a sentence has
// begun, the part before it is finished, and when it is a plain, harmless command (instant.js) it is done at once. The run that comes with
// the whole sentence gets only what is left. Only commands with closed words are done early: never a search, a text or a name that the
// next words could still be part of ("search for cats and dogs"), nothing that deletes, sends, closes or makes something.
import { instantPlan } from "./instant.js";
import { keyOf } from "./routines.js";

const RETRACT = /\b(?:no wait|wait no|scratch that|never mind|cancel that|i mean|actually|not that)\b/i;
const JOIN = /\s*,?\s*\b(?:and then|then|and)\b\s*|\s*,\s*/i;
const RECENT_MS = 60_000, TWICE = 2;
const MAC = new Set(["hide", "arrange", "views", "desktop", "keep_awake", "next_window", "brightness"]);
const FRONT = new Set(["scroll_up", "scroll_down", "top", "bottom", "zoom_in", "zoom_out", "actual_size", "play", "pause", "full_screen", "leave_full_screen", "minimise", "reload", "next_tab", "previous_tab"]);

// Not among them: the Dock, Stage Manager and hidden files. They stay changed, so they wait for the whole sentence.
/** May this call be done before the sentence is over? */
export function harmless({ name, args }) {
  if (name === "open_app") return !args.url && !args.search && !args.file;
  if (name === "mac") return MAC.has(args.do);
  if (name === "in_front") return FRONT.has(args.action);
  return name === "mac_settings" || name === "system_appearance";
}

/** The parts of a partial text that are over: every one but the last, up to the first that is not a harmless command. */
export function finished(text, plan = instantPlan) {
  if (RETRACT.test(text)) return [];
  const parts = String(text).trim().split(JOIN).map((p) => p.trim()).filter(Boolean), out = [];
  for (const p of parts.slice(0, -1)) {
    const calls = plan(p)?.rounds.flat();
    if (!calls?.length || !calls.every(harmless)) break;
    out.push(p);
  }
  return out;
}

export class EarlyClauses {
  /** `act(words)` does one part; `plan` and `now` for tests. */
  constructor(act, { plan = instantPlan, now = Date.now } = {}) { Object.assign(this, { act, plan, now }); this.takes = new Map(); }

  /** A partial text of take `take`. A part has to stand in two partials: a word heard wrong is corrected by the next one. */
  heard(take, text) {
    if (!take || typeof text !== "string") return;
    for (const [k, t] of this.takes) if (this.now() - t.at > RECENT_MS) this.takes.delete(k);
    const t = this.takes.get(take) ?? { did: [], last: "", times: 0, at: 0 };
    this.takes.set(take, t);
    t.at = this.now();
    const next = finished(text, this.plan)[t.did.length];
    if (!next || !this.same(t, text)) { t.last = ""; t.times = 0; return; }
    t.times = keyOf(next) === t.last ? t.times + 1 : 1;
    t.last = keyOf(next);
    if (t.times < TWICE) return;
    t.did.push(next); t.last = ""; t.times = 0;
    this.act(next);
  }

  // What was done is still what the text begins with.
  same(t, text) { const now = finished(text, this.plan).map(keyOf); return t.did.every((d, i) => keyOf(d) === now[i]); }

  drop(take) { this.takes.delete(take); }

  /** The whole sentence: {rest, did}. Everything done already, or nothing: the sentence as it is. */
  left(text) {
    for (const [k, t] of this.takes) {
      if (!t.did.length || !this.same(t, text)) continue;
      this.takes.delete(k);
      let rest = String(text).trim();
      for (const d of t.did) { const i = rest.toLowerCase().indexOf(d.toLowerCase()); rest = rest.slice(i + d.length).replace(/^\s*,?\s*(?:(?:and then|then|and)\b)?\s*/i, ""); }
      return rest ? { rest, did: t.did } : { rest: text, did: [] };
    }
    return { rest: text, did: [] };
  }
}
