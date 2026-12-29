// A thread is the unit of continuation: it spans runs, so "one more sentence" after a run (or
// while it works) continues the same conversation instead of starting over. It owns
//   log            every message of its runs, append-only (images included, until pruned)
//   observedUntil  log[0, observedUntil) has been turned into observations and leaves requests
//   observations   dated, prioritised notes written by the observer (observer.js)
//   currentTask    the observer's view of what the user wants now
// Observations, the current task and the last activity time are persisted with the agent memory
// (agent-memory.json), so a service restart keeps them; the raw log is not.
import { accountNote } from "./sayings.js";
import { settled } from "./settled.js";
import { askNote, takeAsk } from "./clarify.js";
export { ASK_LEAD } from "./clarify.js";
import { randomUUID } from "node:crypto";
import { tag, project, prune, projectedTokens, compact, tokens } from "./projection.js";
import { UNSEEN_NOTE } from "./out-of-sight.js";
import { rememberedNote } from "./native-tools/remember.js";
import { rulesNote } from "./kept-rules.js";
import { withPlaybooks } from "./playbooks.js";
import { pointLine } from "../point/context.js";
import { playNote } from "./goes-on.js";
import { ownPlan } from "./many-apps.js";
import { Asked } from "./repeat.js";

export const IDLE_MS = 15 * 60 * 1000;

export class Thread {
  constructor({ id = randomUUID(), observations = "", currentTask = "", past = [], lastActive = Date.now(), save } = {}) {
    Object.assign(this, { id, observations, currentTask, past, lastActive });
    this.save = save ?? (() => {});
    this.log = [];
    this.observedUntil = 0;
    this.pruned = new Set();
    this.pending = null; // a finished observation, applied at the start of the next run
    this.observing = null; // the observer call in progress
    this.busy = false;
    this.asked = new Asked(); // the words of its runs and whether they changed an app (repeat.js)
  }

  get from() { return this.observedUntil; }

  idle(now = Date.now()) { return !this.busy && now - this.lastActive > IDLE_MS; }

  push(m, info = {}) {
    this.log.push(tag(m, { at: Date.now(), ...info }));
    return m;
  }

  // Observations and the current task, appended to the system prompt.
  memoryBlock() {
    let s = "";
    if (this.observations) {
      s += "\n\nYour observations from earlier in this conversation, oldest first (the messages they came from are no longer shown):" +
        `\n<observations>\n${this.observations}\n</observations>`;
    }
    if (this.currentTask) s += `\n\n<current-task>\n${this.currentTask}\n</current-task>`;
    if (s) s += "\n\nThe newest user message decides what to do now: it may continue the current task, correct it, or start a new one.";
    return s;
  }

  project(system) { return project({ system: system + this.memoryBlock(), log: this.log, from: this.from, pruned: this.pruned }); }

  prune(system, limits) {
    return prune(this, { high: limits.pruneHigh, low: limits.pruneLow, base: tokens(system + this.memoryBlock()) });
  }

  unobservedTokens() { return projectedTokens(this); }

  // Apply a finished observation, only if it still describes the log as it is: the observer saw
  // log[from, cut) on top of `base`; anything else means it is stale, and raw history stays.
  activate() {
    const p = this.pending;
    this.pending = null;
    if (!p || p.from !== this.observedUntil || p.base !== this.observations || p.cut > this.log.length) return false;
    this.observations = p.observations;
    if (p.currentTask) this.currentTask = p.currentTask;
    this.observedUntil = p.cut;
    compact(this);
    this.save(this);
    return true;
  }

  compact() { compact(this); }

  snapshot() {
    return { id: this.id, observations: this.observations, current_task: this.currentTask, last_active: new Date(this.lastActive).toISOString() };
  }
}

// The current thread, restored from and saved to the agent memory.
export class Threads {
  constructor(memory) {
    this.memory = memory;
    const s = memory.loadThread();
    this.current = s?.id ? this.make(s) : null;
  }

  make(s = {}) {
    const id = s.id ?? randomUUID();
    const last = Date.parse(s.last_active ?? "");
    return new Thread({
      id, observations: s.observations ?? "", currentTask: s.current_task ?? "",
      lastActive: Number.isFinite(last) ? last : Date.now(),
      past: this.memory.load().filter((r) => r.thread !== id), // earlier threads' runs, frozen for this thread
      save: (t) => { if (t === this.current) this.memory.saveThread(t.snapshot()); },
    });
  }

  // "continue" joins the current thread unless it has been idle too long; "same" joins it anyway
  // (a follow-up to a run of this thread); "new" starts a fresh one.
  pick(mode = "continue") {
    if (mode === "new" || !this.current || (mode === "continue" && this.current.idle())) this.current = this.make();
    return this.current;
  }

  reset() {
    this.memory.reset();
    this.current = null;
  }
}

// The HUD's context at the moment the user started speaking or typing, as one line before the
// user's words, so the planner can resolve "this", "here", "这个" deictically.
const clean = (s, n = 80) => String(s).replace(/[\s[\]]+/g, " ").trim().slice(0, n);
const quoted = (s) => `"${clean(s).replace(/"/g, "'")}"`;
const has = (v) => (typeof v === "string" && v.trim() ? v : null);

export function renderContext(c) {
  if (!c || typeof c !== "object") return "";
  const parts = [];
  const name = has(c.app_name) && clean(c.app_name);
  const app = has(c.app) && clean(c.app);
  if (name || app) parts.push(`over ${name && app ? `${name} (${app})` : name || app}`);
  const el = c.element && typeof c.element === "object" ? c.element : {};
  const e = [has(el.role) && clean(el.role, 40), has(el.label) && quoted(el.label), has(el.value) && `value ${quoted(el.value)}`].filter(Boolean);
  if (e.length) parts.push(e.join(" "));
  if (has(c.window_title)) parts.push(`window ${quoted(c.window_title)}`);
  const p = c.pointer;
  if (p && Number.isFinite(p.x) && Number.isFinite(p.y)) parts.push(`at screen (${Math.round(p.x)}, ${Math.round(p.y)})`);
  return parts.length ? `[Pointer: ${parts.join(", ")}]` : "";
}

// An app opened while the user was still speaking (early.js): the run goes on from there.
const earlyNote = (app) => (has(app) ? `[Already done while the user was speaking: ${clean(app, 60)} was opened in the background. Do not open it again; go on with the rest.]` : "");

// The user's words for the agent: the pointer line first, then the words, then any playbook they name.
const WHEN = /\b(?:to(?:day|morrow|night)|yesterday|dates?|days?|weeks?|weekend|months?|years?|clash\w*|calendars?|schedules?|meetings?|appointments?|events?|deadlines?|remind\w*|trips?|mornings?|afternoons?|evenings?|(?:mon|tues|wednes|thurs|fri|satur|sun)days?|latest|recent|last|next)\b|今天|明天|昨天|日期|星期|周|月|日程|提醒/i;
/** Today's date, for a request that speaks of time: a model does not know it, and "next Friday" needs it. */
export function nowLine(text, now = new Date()) {
  if (!WHEN.test(String(text ?? ""))) return "";
  const p = (n) => String(n).padStart(2, "0");
  const ymd = (d) => `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`, day = (d, weekday = "long") => d.toLocaleDateString("en-US", { weekday });
  // Counting weekdays forward is where a small model slips, so the coming week is written out.
  const coming = [1, 2, 3, 4, 5, 6, 7].map((n) => new Date(now.getFullYear(), now.getMonth(), now.getDate() + n)).map((d) => `${day(d, "short")} ${ymd(d).slice(5)}`);
  return `[now: ${day(now)} ${ymd(now)} ${p(now.getHours())}:${p(now.getMinutes())}; coming days: ${coming.join(", ")}]`;
}

const TEACH = /\b(?:teach me|show me how (?:to|(?:do|can|could|should|would) (?:i|you|we)|(?:i|you|we|one) (?:do|can|could|should|would|make|use|turn|set|change|add))\b|show me how\s*(?:[.!?]|$)|walk me through|guide me through|apprends-moi|montre-moi comment)/i;
/** "Show me how to get there", "how far it is", "how we get from … to …" ask for a way or a fact, and nobody wants to be taught there. */
const A_WAY = /\b(?:show me|montre-moi) (?:how|comment) (?:(?:to|(?:do|can|could|would|should) (?:i|you|we)|(?:i|you|we|one)(?: can| could| would| should)?) )?(?:get|go|walk|drive|cycle|travel|come|aller|arriver)\b(?! (?:rid|started|it to|this to|that to|the \S+ to))/gi;
/** The user wants to do it with their own hands: one step at a time, shown on the screen. */
export const teaches = (text) => TEACH.test(String(text ?? "").replace(A_WAY, " "));
const teachNote = (text) => (teaches(text) ? "[Teaching, only for the part they want to be shown; anything else in the request you do yourself, completely and first. The user does it, you show it. Never list all the steps. Now: open the app (with a sample file if it needs one: files finds one), observe it with a screenshot, "
  + "mark the ONE place for the first step with mark_screen (shape box, x and y on the screen, size, seconds 30, label: the step in a few words), and answer with that one step and \"say next when you have done it\". "
  + "When they say next: look at what changed, mark_screen shape clear, then mark and say the following step.]" : "");

const WHERE = /\bwhere (?:do|can|would) (?:i|you|we)\b.{0,30}\b(?:turn|switch|change|set|find|enable|disable)\b|\bwhere (?:is|are) the .{2,40}\b(?:setting|switch|option|button)s?\b/i;
/** They ask for the place, not for the deed; and about the Mac unless they name a site or an app. */
const whereNote = (text) => (WHERE.test(text) ? "[Where: show the place, change nothing. It is about this Mac, not the page in front, unless they name a site or an app. Dark mode, Wi-Fi, Bluetooth, AirDrop, focus, brightness: "
  + "Control Center, the two switches at the top right of the menu bar, comes first. mark_screen a box on that spot (Control Center's icon is about 160 points from the right edge, 16 from the top) and say where it is in one sentence, without another way.]" : "");

/** "Close everything you opened", said while a task runs: three pages were opened again only to be closed, 17 s (27 Dec 2026). */
const LEAD = /^(?:(?:and|then|now|okay|ok|so|thanks|thank you|good|great|right|please)[,\s]+)*/i;
const closesOwn = (text) => [text, text.trim().split(/(?<=[.!?])\s+/).at(-1)].some((s) => ownPlan(s.replace(LEAD, "")));
const closeNote = (text) => (closesOwn(String(text ?? "")) ? "[close_opened does this in one call: make it now, before anything else. Open and close nothing yourself.]" : "");

/** A task that begins before the sentence is over (live/live.js). */
const SPEAKING = "[The user is still speaking: this is the beginning of what they ask, and the rest comes with your next tool results. Begin at once with what these words already make certain (open the app or page, find, read, compute). Leave what the rest could change. Numbers, names or a list they have not said yet are about to come: never look for them in the user's files, notes or mail, unless their words point there (\"the folder …\", \"my note about …\"). Prepare what sends, deletes or buys, and leave its last press for the end of the sentence.]";

export function withContext(text, context) {
  const lines = [context?.speaking?.open ? SPEAKING : "", context?.live?.() ?? "", context?.unseen ? UNSEEN_NOTE : "", rememberedNote(), rulesNote(context?.rules), teachNote(text), whereNote(text), accountNote(text), playNote(text), closeNote(text), typeof context?.recent === "string" ? context.recent : "", nowLine(text), renderContext(context), pointLine(context), earlyNote(context?.early), context?.suite ? `(This is one test of a test run the user started; do just this one. The user's rules for the run: ${String(context.suite).replace(/\s+/g, " ").slice(0, 3000)})` : "", context?.did ? `(Done already, while the user was still speaking: ${context.did}.)` : "", context?.tried ? `(Tried directly first, without you, and it did not work: ${String(context.tried).slice(0, 200)}. Do it another way.)` : "", askNote(takeAsk(text))].filter(Boolean);
  const body = withPlaybooks(settled(text));
  const said = lines.length ? `${lines.join("\n")}\n${body}` : body;
  return typeof context?.lookedUp?.text === "string" ? `${context.lookedUp.text}\n\n${said}` : said; // lookahead.js: before the words, which then decide what is done with it
}
