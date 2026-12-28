// A clean stage (Solomon, 28 Dec 2026): when a task first uses an app, whatever it does not need goes out of the way: Claude into the Dock, the
// other apps hidden, never quit, so nothing unsaved is lost and music and calls go on. What stays: the apps of this task, and of the one before
// when the words go on from it. One step of the helper, no model, begun before the app comes up. Off with agent.clearStage: false.
import { hands } from "../hands.js";

const SAME_WORDS = 3, REST_MS = 3 * 60_000;
/** The words are about the open windows themselves. */
const WINDOWS = /\b(?:windows|side by side|split ?(?:screen|view)|next to each other|(?:left|right|top|bottom) (?:half|side|third|corner)|(?:on|to) the (?:left|right)|(?:other|all(?: the| my)?|every|these|those) (?:apps?|tabs?|windows?|programs?)|everything (?:open|else)|fen[êe]tres|ventanas|[àa] (?:gauche|droite)|izquierda|derecha)\b/i;
/** What stands in front belongs to the task. */
const HERE = /\b(?:this|these|here|that (?:page|text|picture|file|window|mail|email|message)|on (?:the|my) screen|selected|selection|ceci|cette|ici|esto|esta|aqu[ií])\b/i;
/** The words go on from the task before. */
const GOES_ON = /^(?:and|then|also|now|ok(?:ay)?|good|great|perfect|thanks|thank you|yes|no|that|instead|but|et|puis|maintenant|y|ahora)\b|\b(?:it|its|them|there|same|too|again|back|instead)\b/i, HEAD = 6;
const PLAYERS = /^(?:music|spotify|podcasts|com\.apple\.(?:music|podcasts)|com\.spotify\.client)$/i, PLAYS = /\b(?:play|pause|resume|skip|next (?:song|track)|previous (?:song|track)|shuffle|song|music|joue|musique|pon|m[úu]sica)\b/i;

const low = (s) => String(s ?? "").trim().toLowerCase(), wordsOf = (s) => low(s).replace(/[^\p{L}\p{N}\s]/gu, " ").split(/\s+/).filter(Boolean);
/** Are these the same request, only heard further? */
const grown = (a, b) => { const x = wordsOf(a), y = wordsOf(b), n = Math.min(SAME_WORDS, x.length, y.length); return n > 0 && x.slice(0, n).join(" ") === y.slice(0, n).join(" "); };

export class ClearStage {
  /** `op(name, args)`: the helper; `on()`: the setting. */
  constructor({ op, on = () => true, now = Date.now, who = hands, log = () => {} }) { Object.assign(this, { op, on, now, who, log, words: null, apps: [], at: 0 }); }

  /** The task works in `app` now (null: on the desktop). Resolves to true when the stage was cleared for it. */
  async for(app, words = "") {
    const name = low(app), first = this.words === null || !grown(this.words, words) || this.now() - this.at > REST_MS;
    if (first) this.apps = this.words !== null && this.now() - this.at <= REST_MS && GOES_ON.test(wordsOf(words).slice(0, HEAD).join(" ")) ? this.apps : [];
    Object.assign(this, { words, at: this.now() });
    if (!first && this.cleared && (!name || this.apps.includes(name))) return false;
    if (name && !this.apps.includes(name)) this.apps = [...this.apps, name];
    if (!this.on() || WINDOWS.test(words) || (PLAYERS.test(name) && PLAYS.test(words))) return false;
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
  if (!may) return { for: async () => false };
  return (rt.clearStage ??= new ClearStage({ op: (op, args) => rt.executor.op(op, args, 1500), on: () => rt.cfg?.agent?.clearStage !== false, log: (s) => rt.log?.(s) }));
}
