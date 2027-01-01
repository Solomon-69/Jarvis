// A clean stage (Solomon, 28 Dec 2026): when a task first uses an app, whatever it does not need goes out of the way: Claude into the Dock, the
// other apps out of sight at once and, when the task is over, closed in the ordinary way; one that would lose or stop something stays, hidden. What stays: the apps of this task, and of the one before
// when the words go on from it. One step of the helper, no model, begun before the app comes up. Off with agent.clearStage: false.
import { hands } from "../hands.js";
import { whichBrowser } from "./browser.js";
import { limitOf } from "./app-limit.js";
import { keepsOpen, watchesMac } from "./keeps-open.js";
import { exec } from "./native-tools/sh.js";

const SAME_WORDS = 3, REST_MS = 3 * 60_000;
const ASKED_MS = 10 * 60_000; // an app they asked for by name is only put out of sight that long: the calculator was closed 11 s after "Open the calculator" (31 Dec 2026)
const DONE_MS = 4000, LOOK_MS = 2000, GIVE_UP_MS = 15 * 60_000;
/** Never closed by itself: keep-awake, the Finder, Claude and Jarvis. */
const STAYS = /^(?:com\.apple\.finder|com\.anthropic\.claudefordesktop|com\.solomon\.macpilot|com\.aboudjem\.sleepless)$/i, STAYS_BY_NAME = /^(?:finder|claude|jarvis|awayke|sleepless)$/i;
const TERMINALS = /^(?:com\.apple\.terminal|com\.googlecode\.iterm2|com\.mitchellh\.ghostty|dev\.warp\..*|net\.kovidgoyal\.kitty|org\.alacritty)$/i;
const SHELLS = /(?:^|\/|-)(?:login|zsh|bash|fish|sh|tcsh)$/;
/** Does a command run in a terminal window? `ps` lists: tty, state, command. */
export const commandRuns = (ps) => String(ps).split("\n").some((l) => { const [tty, state, ...cmd] = l.trim().split(/\s+/); return /^ttys/.test(tty ?? "") && /\+/.test(state ?? "") && !SHELLS.test(cmd[0] ?? "") && cmd[0] !== "ps"; });
export const downloading = (files) => files.some((f) => /\.(?:download|crdownload|part|opdownload)$/i.test(f));
/** Why closing this app would lose or stop something, beyond what the helper sees itself (unsaved words, a box, sound); null when it would not. */
export async function loses(app) {
  if (STAYS.test(app.id) || STAYS_BY_NAME.test(app.name)) return "it always stays";
  if (TERMINALS.test(app.id) && commandRuns(await exec("/bin/ps", ["-axo", "tty=,stat=,comm="], { timeout: 2000 }).catch(() => "ttys0 + unknown"))) return "a command is running in it";
  if (keepsOpen(app)) return "it always stays: its pages and what they keep would be lost";
  if (watchesMac(app)) return "somebody may be watching or controlling the Mac with it, or a whole other computer runs in it";
  return null;
}
/** The words are about the open windows themselves. */
const WINDOWS = /\b(?:windows|side by side|split ?(?:screen|view)|next to each other|(?:left|right|top|bottom) (?:half|side|third|corner)|(?:on|to) the (?:left|right)|(?:other|all(?: the| my)?|every|these|those) (?:apps?|tabs?|windows?|programs?)|everything (?:open|else)|fen[êe]tres|ventanas|[àa] (?:gauche|droite)|izquierda|derecha)\b/i;
/** Two apps are to be seen at the same time, or something goes from one to the other. */
const TOGETHER = /\b(?:side by side|at the same time|at once|simultaneously|next to|beside|alongside|compare|both|together|as well|aussi|también|copy|copies|drag|paste|transfer|c[ôo]te [àa] c[ôo]te|al lado)\b/i;
/** What stands in front belongs to the task. */
const HERE = /\b(?:this|these|here|that (?:page|text|picture|file|window|mail|email|message)|on (?:the|my) screen|selected|selection|ceci|cette|ici|esto|esta|aqu[ií])\b/i;
/** The words go on from the task before. */
const GOES_ON = /^(?:and|then|also|now|ok(?:ay)?|good|great|perfect|thanks|thank you|yes|no|that|instead|but|et|puis|maintenant|y|ahora)\b|\b(?:it|its|them|there|same|too|again|back|instead|as well|another|aussi|también)\b/i, HEAD = 6;
const OPENS = /^(?:please |now |then |and |also )*(?:open|launch|start|bring up|show me|ouvre[rz]?|lance[rz]?|abre|abra|öffne)\b/i;
const ONE_BREATH_MS = 6000; // "Open Notes and Calendar": opened one after the other, and both were asked for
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
  constructor({ op, on = () => true, now = Date.now, who = hands, log = () => {}, browser = async () => "Safari", close = null, working = () => false, why = loses, timers = globalThis }) { Object.assign(this, { op, on, now, who, log, browser, close, working, why, timers, away: new Map(), asked: new Map(), words: null, apps: [], at: 0 }); }

  /** A request begins, or is heard a little further: what its words name for certain need not be waited for. */
  async begin(words) {
    const apps = namedIn(words);
    if (!apps) return false;
    const names = await Promise.all(apps.map((a) => (a === "browser" ? this.browser().catch(() => "Safari") : a)));
    return this.for(names, words);
  }

  /** The task works in `app` now (null: on the desktop). Resolves to true when the stage was cleared for it. */
  async for(app, said = "") {
    const words = wordsOf(said).length ? said : this.words ?? ""; // a step that does not know the words belongs to the task that goes on
    const names = [app].flat().filter(Boolean).map((a) => IDS[low(a)] ?? low(a).replace(/^com\.apple\./, "").replace(/\.app$/, "")), first = this.words === null || !(words === this.words || grown(this.words, words)) || this.now() - this.at > REST_MS;
    if (first) this.apps = this.words !== null && this.now() - this.at <= REST_MS && GOES_ON.test(wordsOf(words).slice(0, HEAD).join(" ")) ? this.apps : [];
    const also = first && names.length > 0 && this.apps.length === 0 && this.words !== null && this.now() - this.at < ONE_BREATH_MS && OPENS.test(words) && OPENS.test(this.words) ? this.opening ?? [] : [];
    this.apps = [...new Set([...this.apps, ...also])];
    this.opening = OPENS.test(words) ? [...new Set([...(first ? also : this.opening ?? []), ...names])] : [];
    Object.assign(this, { words, at: this.now() });
    if (also.length) this.joined = [...new Set([...also, ...names])]; else if (names.length > 1) this.joined = names; else if (first || (names[0] && !this.joined?.includes(names[0]))) this.joined = null; // parts that run at the same time: one that opens its app must not hide the others'
    for (const n of names) if (OPENS.test(words)) this.asked.set(n, this.at);
    const now = names.length === 1 ? names[0] : null, both = !!this.joined || TOGETHER.test(words); // the one that is worked in; the task's other apps come back when it is their turn
    if (!first && this.cleared && names.every((n) => this.apps.includes(n)) && (both || !now || now === this.front)) return false;
    this.apps = [...new Set([...this.apps, ...names])];
    if (!this.on() || WINDOWS.test(words) || (names.length > 0 && names.every((n) => PLAYERS.test(n)) && PLAYS.test(words))) return false;
    this.cleared = false; this.front = now;
    if (this.who.apart || (this.who.busy && this.who.kind === "type")) return false; // they work somewhere else: at the next app, or at the end
    const r = await this.op("clear_stage", { keep: now && !both && !HERE.test(words) ? [now] : this.apps, front: HERE.test(words) }).catch((e) => ({ error: e.message }));
    if (r?.error) { this.log(`stage: ${r.error}`); return false; }
    this.cleared = true;
    for (const a of r?.apps ?? []) this.away.set(low(a.name), a);
    this.later();
    this.log(`stage: clear for ${this.apps.join(", ") || "the desktop"}${r?.hidden?.length ? `; hidden: ${r.hidden.join(", ")}` : ""}${r?.docked?.length ? `; in the Dock: ${r.docked.join(", ")}` : ""} (${Math.round(r?.ms ?? 0)} ms)`);
    return true;
  }
}

/** "Put X and Y side by side": only those are to be seen, whatever the words were. The names of the apps that went out of sight; what can be closed is
 *  closed later, one after the other, like after any task. */
ClearStage.prototype.only = async function only(apps) {
  const keep = apps.map((a) => IDS[low(a)] ?? low(a));
  if (!this.on()) return [];
  Object.assign(this, { apps: [...new Set([...this.apps, ...keep])], joined: keep, at: this.now(), cleared: true });
  const r = await this.op("clear_stage", { keep, front: false });
  if (r?.error) { this.log(`stage: ${r.error}`); return []; }
  for (const a of r?.apps ?? []) this.away.set(low(a.name), a);
  this.later();
  return [...(r?.hidden ?? []), ...(r?.docked ?? [])];
};

/** Once the task is over: what was put out of sight is closed, one app after the other. */
Object.assign(ClearStage.prototype, {
  later() {
    if (!this.close || !this.away.size || this.timer) return;
    this.timer = this.timers.setInterval(() => { if (!this.working() && this.now() - this.at > DONE_MS) void this.finish(); else if (this.now() - this.at > GIVE_UP_MS) this.rest(); }, LOOK_MS);
    this.timer?.unref?.();
  },
  rest() { this.timers.clearInterval(this.timer); this.timer = null; },
  async finish() {
    this.rest();
    const some = [...this.away.values()], closed = [], stay = [], begun = this.at;
    this.away.clear();
    for (const a of some) {
      if (this.at !== begun) { this.away.set(low(a.name), a); continue; } // the next task has begun: first that
      if (this.apps.includes(low(a.name)) || this.apps.includes(IDS[low(a.id)] ?? low(a.id)) || low(this.words).includes(low(a.name))) { this.away.set(low(a.name), a); continue; } // perhaps after the next task
      const askedAt = this.asked.get(low(a.name)) ?? this.asked.get(IDS[low(a.id)] ?? low(a.id));
      if (this.now() - (askedAt ?? -Infinity) < ASKED_MS) { this.away.set(low(a.name), a); stay.push(`${a.name} (they asked for it a moment ago)`); continue; }
      const why = await this.why(a).catch(() => "nobody knows what it is doing");
      if (why) { stay.push(`${a.name} (${why})`); continue; }
      if (await this.close(a).catch(() => false)) closed.push(a.name); else stay.push(`${a.name} (it would lose something)`);
    }
    if (closed.length || stay.length) this.log(`stage: ${closed.length ? `closed: ${closed.join(", ")}` : "nothing closed"}${stay.length ? `; only hidden: ${stay.join(", ")}` : ""}`);
    return { closed, stay };
  },
});

export function clearStageOf(rt) {
  const may = process.platform === "darwin" && typeof rt?.executor?.op === "function";
  if (!may) return { for: async () => false, begin: async () => false };
  return (rt.clearStage ??= new ClearStage({ op: (op, args) => rt.executor.op(op, args, 1500), on: () => rt.cfg?.agent?.clearStage !== false, log: (s) => rt.log?.(s), browser: async () => (await whichBrowser("open_app")).app, close: (a) => limitOf(rt).close(a), working: () => rt.working?.() ?? false }));
}
