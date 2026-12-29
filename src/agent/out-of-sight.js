// Work out of sight (the user's words of 29 Dec 2026): "in the background", "without showing me", "don't show me". The task runs behind what is on the
// screen: while `hands.unseen` is set, everything that asks `hands.apart` stays behind, exactly as when the person works in an app of their own. Where
// the task worked is written down meanwhile. Its answer carries the code "show_me", for which the app puts a button "Show me" beside the words
// (OutputCard.swift); the button says "show me what you did", so the button and the words are one way. Only then its windows come up and are laid out.
import { hands as theHands } from "../hands.js";
import { Stage } from "./stage.js";
import { isBrowser } from "./weblink.js";
import { tidyOf } from "./tidy.js";
import { plainText } from "./live/split.js";

/** What the app does with the answer of such a task (HUDModel+Events.swift). */
export const SHOW_ME = "show_me";
/** For the one who decides: nothing is wrong when no window comes to the front. */
export const UNSEEN_NOTE = "(The user wants this done out of sight. Your windows stay behind on purpose: never ask for front, never activate an app, and do not say that something is open in front of them. Leave the document or page with the result open. Jarvis itself offers to show it afterwards, so do not offer that.)";

const LATE_MS = 1500; // what the last tool shows is still on its way when the answer goes out
const HEARD_MS = 30_000; // a sentence that never became a task hides nothing for longer
const KEPT_MS = 30 * 60_000, BARE_MS = 5 * 60_000, MOST = 2;

const BACK = String.raw`(?:in|on) the background|en arri[eè]re[- ]plan|en segundo plano`;
const NOT = new RegExp(String.raw`\b(?:not|never|don'?t|do not|isn'?t|instead of|rather than|pas|no)\b[^,.;]{0,40}\b(?:${BACK})`, "i");
/** The words begin with it: whatever follows is the task. "In the background of the slide" is a place in a picture. */
const FIRST = new RegExp(String.raw`^\W*(?:(?:hey|ok(?:ay)?|jarvis|please|now|and|so|can you|could you|would you|i want you to|work|stay)\b[\s,]*)*(?:${BACK})\b(?!\s+(?:of|colou?r|image|picture|layer|there|is|are|de|del)\b)`, "i");
/** It ends the words or a part of them. */
const LAST = new RegExp(String.raw`\b(?:${BACK})(?:,? (?:please|for me|while i\b.*|so (?:that )?i\b.*|and tell me\b.*|and let me know\b.*))?\s*(?:[,.;!]|and\b|$)`, "i");
/** There the background is a part of a picture, a sound, or what a question is about. */
const SCENE = /\b(?:draw|paint|sketch|illustrate|blur|crop|erase|retouch|play|hum|dessine\w*|peins|joue\w*|dibuja|pinta|toca)\b|\b(?:picture|photo|image|drawing|slide|poster|scene|painting|wallpaper|logo|card|flyer|banner|cover|thumbnail|video|music|noise|song|voices?)\b[^,.;]{0,40}\bin the background\b|\b(?:remove|move|hide|circle|describe) (?:the|that|this) (?:(?!from\b|to\b|into\b|of\b)\w+ ){1,3}in the background\b|^\W*(?:what|who|whose|which|where|why|is|are|was|were|does|do you (?:see|hear))\b/i;
const NOTHING_MORE = String.raw`(?:\s+(?:it|this|that|anything|everything|me|(?:any|the|your)\s+(?:windows?|work|steps?)|what you(?:'re| are)? (?:do|doing)|how you do it))?(?:\s+(?:while|until|till|yet|please|when|just|and)\b.*)?\s*(?:[,.;!]|$)`;
const HIDDEN = [
  new RegExp(String.raw`\bwithout (?:showing|letting) me(?: see)?${NOTHING_MORE}`, "i"),
  new RegExp(String.raw`\b(?:don'?t|do not) (?:show me|let me see)${NOTHING_MORE}`, "i"),
  /\bwithout (?:me (?:seeing|watching)|opening (?:any |the )?windows?(?: in front(?: of me)?)?|(?:any )?windows? (?:popping|coming) up)\b/i,
  /\b(?:out of (?:my )?sight|behind the scenes)\b/i,
  /\bi (?:don'?t|do not) (?:want|need|have) to (?:see|watch) (?:it|this|that|you|anything|what you(?:'re| are)? do(?:ing)?)\b/i,
  /\bsans (?:me (?:le |la |les |rien )?montrer|que je (?:le )?voie)\b|\ben coulisses?\b/i,
  /\bsin (?:mostr[aá]r?(?:me)?(?:lo|la)?|ense[ñn][aá]r?(?:me)?(?:lo|la)?|que (?:yo )?lo vea)\b/i,
];
const straight = (s) => String(s ?? "").replace(/[\u2018\u2019]/g, "'").trim();

/** Do these words ask for a task to be done out of sight? */
export function unseenAsked(words) {
  const s = straight(words);
  if (!s) return false;
  if (HIDDEN.some((re) => re.test(s))) return true;
  if (NOT.test(s)) return false;
  return FIRST.test(s) || (LAST.test(s) && !SCENE.test(s));
}

const LEAD = String.raw`^(?:(?:yes|yeah|ok(?:ay)?|sure|please|jarvis|hey|now|and|so|oui|s[ií])\b[\s,]*)*`, TAIL = String.raw`(?:\s+(?:now|then|please|again|jarvis))*$`;
const WHAT = String.raw`what you(?:'ve| have)?(?: just)? (?:did|done|made|found)(?: in the background)?|(?:the |your )(?:work|results?|windows?|finished (?:work|task))`;
const SHOWS = new RegExp(String.raw`${LEAD}(?:(?:can|could|will) you )?(?:show me|let me see|can i see|may i see) (?:${WHAT})${TAIL}|${LEAD}(?:montre[- ]moi|fais voir) ce que tu as fait${TAIL}|${LEAD}(?:mu[eé]strame|ens[eé][ñn]ame) lo que has hecho${TAIL}`, "i");
const BARE = new RegExp(String.raw`${LEAD}(?:show me|show (?:it|that)(?: to me)?|let me see(?: it| that)?|montre[- ]moi|mu[eé]stramelo)${TAIL}`, "i");
const low = (s) => String(s ?? "").toLowerCase(), OWN = /^(?:jarvis|browser|com\.solomon\.macpilot)$/i;

export class OutOfSight {
  constructor({ stage, tidy = () => ({}), hands = theHands, now = Date.now, log = () => {}, timers = globalThis } = {}) { Object.assign(this, { stage, tidy, hands, now, log, timers, task: null, last: null }); }

  /** A request, or the beginning of one that is still being said. True when it is to be done out of sight. */
  begin(words) {
    const before = this.task;
    this.task = null;
    if (!unseenAsked(words)) { this.hands.unseen = null; return false; }
    // The same sentence, heard further: what was done of it already belongs to it.
    const same = before && !before.over && low(words).startsWith(low(before.words).replace(/\W+$/, ""));
    const task = this.task = { words, run: same ? before.run : null, places: same ? before.places : [], over: false };
    this.hands.unseen = { worked: (at) => this.worked(task, at) };
    if (!task.run) this.timers.setTimeout(() => { if (!task.run) this.seen(task); }, HEARD_MS)?.unref?.();
    return true;
  }

  /** The run that carries the request out. */
  takes(run) { if (this.task && !this.task.over && run?.id) this.task.run ??= run.id; }

  worked(task, at) {
    if (!at?.app || OWN.test(at.app)) return;
    const was = task.places.find((p) => low(p.app) === low(at.app));
    task.places = [...task.places.filter((p) => p !== was), { ...was, ...at }];
  }

  /** The app the task worked in last: for whoever asks what is in front, which is the person's own app now. */
  front(runId) { return this.of(runId)?.places.at(-1)?.app ?? null; }
  of(runId) { return [this.task, this.last].find((t) => t && runId && t.run === runId) ?? null; }

  /** Whether an event is of a task nobody is to see: its steps move no pointer. */
  hides(ev) { return !!ev.run_id && this.task?.run === ev.run_id && !this.task.over; }

  /** The task is done: true when there is something to show. */
  ended(runId, ok) {
    const task = this.task;
    if (!task || task.over || task.run !== runId) return false;
    Object.assign(task, { over: true, at: this.now(), shown: false });
    this.timers.setTimeout(() => this.seen(task), LATE_MS)?.unref?.();
    if (!task.places.length) return false;
    this.last = task;
    return !!ok;
  }

  /** From here on windows may come up again, unless another task out of sight has begun. */
  seen(task) { if (this.task !== task) return; this.task = null; this.hands.unseen = null; }

  /** The pages it had only read are closed again: a browser is no place of the result any more, when there is another. */
  closedPages(runId) {
    const task = this.of(runId), rest = task?.places.filter((p) => !isBrowser(p.app)) ?? [];
    if (rest.length) task.places = rest;
  }

  /** "Show me what you did", and right after it is done also "show it". */
  asks(words) {
    const t = this.last, age = t ? this.now() - t.at : Infinity, s = plainText(straight(words)).trim();
    return (age < KEPT_MS && SHOWS.test(s)) || (age < BARE_MS && !t.shown && BARE.test(s));
  }

  /** Brings the windows of the last such task up and lays them out: one over the whole screen, two beside each other. */
  async show() {
    const task = this.last;
    if (!task) return { ok: false, text: "There is nothing left to show." };
    this.hands.unseen = null;
    const places = task.places.slice(-MOST), stage = this.stage(), up = [];
    await stage.clear?.(places.map((p) => p.app)); // once for all of them: the second would put the first away
    for (const p of places) if (await stage.bringPlace(p, { clear: false }).catch((e) => { this.log(`out of sight: ${p.app}: ${e.message}`); return false; })) up.push(p.app);
    if (!up.length) return { ok: false, text: `I could not bring ${places.map((p) => p.app).join(" and ")} to the front.` };
    const tidy = this.tidy(), r = tidy.pair ? await tidy.pair(...up).catch((e) => { this.log(`out of sight: ${e.message}`); return null; }) : null;
    task.shown = true;
    const gone = up.filter((a) => /^(?:none|closed)$/.test(r?.left?.[a] ?? "")), there = up.filter((a) => !gone.includes(a));
    if (!there.length) return { ok: false, text: `${gone.join(" and ")} ${gone.length > 1 ? "have" : "has"} no window open any more.` };
    return { ok: true, text: `Here it is, in ${there.join(" and ")}.` };
  }
}

/** The one of the service. */
export const sightOf = (rt) => (rt ? (rt.sight ??= new OutOfSight({ stage: () => new Stage(rt, { on: true }), tidy: () => tidyOf(rt), log: (s) => rt.log?.(s) })) : new OutOfSight());
