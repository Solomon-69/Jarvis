// A clean stage (Solomon, 28 Dec 2026): when a task first uses an app, whatever it does not need goes out of the way: Claude into the Dock, the
// other apps hidden, never quit, so nothing unsaved is lost and music and calls go on. What stays: the apps of this task, and of the one before
// when the words go on from it. One step of the helper, no model, begun before the app comes up. Off with agent.clearStage: false.
import { hands } from "../hands.js";
import { whichBrowser } from "./browser.js";

const SAME_WORDS = 3, REST_MS = 3 * 60_000;
/** The words are about the open windows themselves. */
const WINDOWS = /\b(?:windows|side by side|split ?(?:screen|view)|next to each other|(?:left|right|top|bottom) (?:half|side|third|corner)|(?:on|to) the (?:left|right)|(?:other|all(?: the| my)?|every|these|those) (?:apps?|tabs?|windows?|programs?)|everything (?:open|else)|fen[êe]tres|ventanas|[àa] (?:gauche|droite)|izquierda|derecha)\b/i;
/** What stands in front belongs to the task. */
const HERE = /\b(?:this|these|here|that (?:page|text|picture|file|window|mail|email|message)|on (?:the|my) screen|selected|selection|ceci|cette|ici|esto|esta|aqu[ií])\b/i;
/** The words go on from the task before. */
const GOES_ON = /^(?:and|then|also|now|ok(?:ay)?|good|great|perfect|thanks|thank you|yes|no|that|instead|but|et|puis|maintenant|y|ahora)\b|\b(?:it|its|them|there|same|too|again|back|instead)\b/i, HEAD = 6;
const PLAYERS = /^(?:music|spotify|podcasts|com\.apple\.(?:music|podcasts)|com\.spotify\.client)$/i, PLAYS = /\b(?:play|pause|resume|skip|next (?:song|track)|previous (?:song|track)|shuffle|song|music|joue|musique|pon|m[úu]sica)\b/i;

/** Apps that the words name for certain, so that nothing has to be waited for. "browser": the one this Mac uses. */
const NAMED = [["Microsoft Excel", /\bexcel\b/i], ["Microsoft Word", /\b(?:in|into|with|microsoft) word\b|\bword (?:file|doc(?:ument)?|page|letter)\b/i], ["Microsoft PowerPoint", /\bpower ?point\b/i], ["TextEdit", /\btext ?edit\b/i],
  ["Maps", /\b(?:in|on|open|apple) maps\b/i], ["Notes", /\b(?:in|into|to|open|apple) (?:my )?notes\b/i], ["browser", /^(?:please )?(?:search|google)\b(?! (?:my|for (?:the|my) (?:file|folder|mail)))|\b(?:online|(?:on|search) the (?:web|internet))\b/i]];
const DESKTOP = /\b(?:folder|files?|make|create|put|save|move)\b.*\bon(?:to)? (?:the|my) desktop\b/i, ASKS = /^(?:what|who|whose|why|when|where|which|is|are|was|were|does|do|did|how)\b/i;
/** The apps a request names, the one named first in front; [] for the desktop itself, null when that cannot be told yet. */
export function namedIn(words) {
  if (ASKS.test(words)) return null;
  const apps = NAMED.map(([app, re]) => ({ app, at: re.exec(words)?.index ?? -1 })).filter((x) => x.at >= 0).sort((a, b) => a.at - b.at).map((x) => x.app);
  return apps.length ? apps : DESKTOP.test(words) ? [] : null;
}

const IDS = { "com.apple.safari": "safari", "com.google.chrome": "google chrome", "com.apple.finder": "finder", "com.apple.maps": "maps", "com.apple.textedit": "textedit", "com.microsoft.excel": "microsoft excel", "com.microsoft.word": "microsoft word" };
const low = (s) => String(s ?? "").trim().toLowerCase(), wordsOf = (s) => low(s).replace(/[^\p{L}\p{N}\s]/gu, " ").split(/\s+/).filter(Boolean);
/** Are these the same request, only heard further? */
const grown = (a, b) => { const x = wordsOf(a), y = wordsOf(b), n = Math.min(SAME_WORDS, x.length, y.length); return n > 0 && x.slice(0, n).join(" ") === y.slice(0, n).join(" "); };

export class ClearStage {
  /** `op(name, args)`: the helper; `on()`: the setting. */
  constructor({ op, on = () => true, now = Date.now, who = hands, log = () => {}, browser = async () => "Safari" }) { Object.assign(this, { op, on, now, who, log, browser, words: null, apps: [], at: 0 }); }

  /** A request begins, or is heard a little further: what its words name for certain need not be waited for. */
  async begin(words) {
    const apps = namedIn(words);
    if (!apps) return false;
    const names = await Promise.all(apps.map((a) => (a === "browser" ? this.browser().catch(() => "Safari") : a)));
    return this.for(names, words);
  }

  /** The task works in `app` now (null: on the desktop). Resolves to true when the stage was cleared for it. */
  async for(app, words = "") {
    const names = [app].flat().filter(Boolean).map((a) => IDS[low(a)] ?? low(a)), first = this.words === null || !grown(this.words, words) || this.now() - this.at > REST_MS;
    if (first) this.apps = this.words !== null && this.now() - this.at <= REST_MS && GOES_ON.test(wordsOf(words).slice(0, HEAD).join(" ")) ? this.apps : [];
    Object.assign(this, { words, at: this.now() });
    if (!first && this.cleared && names.every((n) => this.apps.includes(n))) return false;
    this.apps = [...new Set([...this.apps, ...names])];
    if (!this.on() || WINDOWS.test(words) || (names.length > 0 && names.every((n) => PLAYERS.test(n)) && PLAYS.test(words))) return false;
    this.cleared = false;
    if (this.who.apart || (this.who.busy && this.who.kind === "type")) return false; // they work somewhere else: at the next app, or at the end
    const r = await this.op("clear_stage", { keep: this.apps, front: HERE.test(words) }).catch((e) => ({ error: e.message }));
    if (r?.error) { this.log(`stage: ${r.error}`); return false; }
    this.cleared = true;
    this.log(`stage: clear for ${this.apps.join(", ") || "the desktop"}${r?.hidden?.length ? `; hidden: ${r.hidden.join(", ")}` : ""}${r?.docked?.length ? `; in the Dock: ${r.docked.join(", ")}` : ""} (${Math.round(r?.ms ?? 0)} ms)`);
    return true;
  }
}

export function clearStageOf(rt) {
  const may = process.platform === "darwin" && typeof rt?.executor?.op === "function";
  if (!may) return { for: async () => false, begin: async () => false };
  return (rt.clearStage ??= new ClearStage({ op: (op, args) => rt.executor.op(op, args, 1500), on: () => rt.cfg?.agent?.clearStage !== false, log: (s) => rt.log?.(s), browser: async () => (await whichBrowser("open_app")).app }));
}
