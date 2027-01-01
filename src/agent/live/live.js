// Doing while they speak. Every partial text of a take (POST /agent/early) comes here. The sentence is cut into its parts (split.js); a
// part is done as soon as it is over, or has stood still for a moment, while the rest is still being said. Plain parts are done by Jarvis
// itself (plan.js); from the first one that needs thinking on, the connected agent works, and gets the words as they come. "No wait" takes
// back what was just done. What sends, deletes or buys waits for the end of the sentence, which can still change who or what it is about.
import { announced, onlyBegun } from "../intent.js";
import { planPart, WEIGHTY } from "./plan.js";
import { isLong } from "../long.js";
import { HALF_SAID } from "../native-tools/press-here.js";
import { aboutSound } from "../sound-rules.js";
import { heardNames, plainSpeech } from "../plain-speech.js";
import { isBrowser } from "../weblink.js";
import { widen } from "./widen.js";
import { goesOn, tells, asks, leadsTo, dictates, hangs, parts, plainText, same } from "./split.js";

const KEEP_MS = 60_000, PLACE_MS = 30_000, HOLD_MS = 220, OPEN_MS = 520, THINK_MS = 420, SURE_MS = 700, SLOW_MS = 900; // how long the last part has to stand: closed words, words that can go on, words for the agent
// The same once the voice has fallen quiet: the words are whole. What was done too soon is put right (commit).
const QUIET = { hold: 0, press: 140, open: 180, ends: 240, think: 240, guess: 450 };
const PRESSES = new Set(["first_rule", "press_here", "press_named"]); // a press cannot be taken back
/** Closes or hides many things at once: never begun while somebody may still be saying which ones, for nobody can take it back. */
const sweeps = (c) => c.name === "close_opened" || (c.name === "mac" && /^(?:close_all|hide_all|force_quit)$/.test(c.args?.do ?? "") && !c.args.only);
const PUTS_RIGHT_MS = 15_000, SAYS_NO = /^\W*(?:(?:oh|uh|um|er)\W+)?(?:no|nope|sorry|wait|i meant?)\b/i; // a sentence that puts right the one before it
const LIGHT = new Set(["show_app", "web_go", "show_place"]); // opening something is never weighty, whatever it is called: Font Book
const HEAD = 3, TAIL = 2; // words by which a part is found again, and by which the end of a sentence is known
const LAST_MS = 9000, READ_MS = 450; // how long the agent is held back while the words are being read (understand.js)
/** The words without the wrapping of speech, names spelt right. */
const clean = (text) => heardNames(plainSpeech(text));
// "go to the music" was the start of "… tab", "start the memo" of "… memory game", and Music and Memo opened over the page (28 Dec 2026).
// Only "open" and "launch" speak of an app; after other words "the" begins a name that mostly goes on.
const NAME_GOES_ON = /^\W*(?:(?:and|then|now|please)\s+)*(?!(?:open|launch)\b)\p{L}+(?:\s+(?:me|to|on))*\s+(?:the|my|this|that)\s+\S+\W*$/iu;
const LONE = /^\W*(?:(?:and|then)\s+)*(?:play|open|search|click|press|find)\W*$/i; // "play" … "the first one"
// "click download", then "click downloads": one press, not two.
const keyOf = (calls) => JSON.stringify(calls ?? null, (k, v) => (k === "act" ? v.toLowerCase().replace(/(\p{L}{3,})s\b/gu, "$1") : v));

const SAYS_NOTHING = new Set("please now ok okay thanks thank you for me then and so app the a uh um just right quickly there".split(" "));

export class Live {
  /** `act(calls, words)` -> { ok, text, undo }, `agent(words, context)` -> a run, or null when none may start; the rest for tests. */
  constructor({ act, agent = () => null, plan = planPart, understand = null, ahead = null, begins = () => {}, log = () => {}, now = Date.now, timers = globalThis }) { Object.assign(this, { act, agent, plan, understand, ahead, begins, log, now, timers }); this.takes = new Map(); }

  /** The words so far. `first`: said right after the name, so they are for Jarvis. `final`: nothing more comes. `quiet`: the voice has stopped for now. */
  heard(take, raw, { first = true, final = false, quiet = false } = {}) {
    if (!take || typeof raw !== "string" || !raw.trim()) return null;
    const text = clean(raw);
    if (aboutSound(text)) return this.sound(take, { text, raw, final, quiet }); // "pause the video" … "when I clap": not now
    for (const [k, t] of this.takes) if (this.now() - t.at > KEEP_MS && !t.agentRun) this.takes.delete(k);
    const t = this.takes.get(take) ?? { id: take, did: [], idle: this.afterLast(), told: 0, first };
    this.takes.set(take, t);
    this.latest = t;
    Object.assign(t, { at: this.now(), text, raw, final, quiet, first });
    if (!t.did.length && !t.agentRun && !t.join) this.joins(t, text);
    const { parts: heard, back } = parts(t.join ? t.join + text : text), list = t.agentRun ? this.since(t, this.widen(heard)) : this.widen(this.clearer(t, heard));
    if (!first && !asks(list[0]?.text ?? "") && !leadsTo(list[0]?.text ?? "") && !t.did.length) return t; // talk that asks for nothing is not for Jarvis
    this.timers.clearTimeout(t.timer);
    const last = list.at(-1)?.text ?? "";
    t.twice = last !== "" && last === t.last;
    t.last = last;
    t.list = list;
    this.better(t);
    if (back || (t.back && list.length < t.did.length)) this.shorten(t, list.length);
    t.back = back;
    if (first) this.begins(text); // the screen is cleared as soon as an app is named (clear-stage.js)
    this.lookAhead(t);
    this.go(t);
    return t;
  }

  // "Make it quieter." was done, and "No, darker, I meant" came as a sentence of its own: it puts right the last thing done (31 Dec 2026).
  joins(t, text) {
    const last = this.last;
    if (!last || this.now() - last.at > PUTS_RIGHT_MS || !SAYS_NO.test(text)) return;
    const join = `${last.text.replace(/[\s,.;:!?…]+$/, "")}, `, now = parts(join + text).parts;
    if (now.length !== last.did.length || same(now.at(-1).text, last.did.at(-1).words) || !this.plan(now.at(-1).text, {})) return;
    Object.assign(t, { join, did: last.did.slice(), kept: last.did.length - 1 });
    this.last = null;
  }

  // "Open Song Maker, … and stop the music when I clap": no part is done by itself any more, but the page that was named stays open.
  sound(take, now) {
    const t = this.takes.get(take);
    if (!t?.ahead?.opened.length) { this.drop(take); return null; }
    this.timers.clearTimeout(t.timer);
    this.shorten(t, 0);
    Object.assign(t, { at: this.now(), ...now, list: [] });
    this.ahead.heard(t, t.text, { quiet: t.quiet, final: t.final, after: t.idle, strict: true });
    return t;
  }

  // Searches are opened by rule, before anybody has thought about them (ahead.js).
  lookAhead(t) {
    if (!this.ahead) return;
    const at = this.place(t, t.did.length), here = at.old ? {} : { site: at.site ?? null, app: at.app && !isBrowser(at.app) ? at.app : null };
    // A place in the part that is next is opened by that part itself; behind, while something asked for before it is still to be done.
    const part = (words) => t.list.findIndex((p, i) => i >= t.did.length && plainText(p.text).includes(plainText(words))), next = t.list[t.did.length];
    const mine = (words) => !t.agentRun && part(words) === t.did.length && !!this.plan(next.text, this.place(t, t.did.length));
    const behind = (words) => !!t.agentRun || t.list.slice(t.did.length, Math.max(t.did.length, part(words))).some((p) => asks(p.text));
    this.ahead.heard(t, t.text, { behind, at: here, quiet: t.quiet, final: t.final, after: t.idle, own: (words) => mine(words) || t.did.some((d) => d.calls.some((c) => c.name === "web_go" || c.name === "show_app") && plainText(d.words).includes(plainText(words))) });
  }

  // Words no pattern knows, read by the Mac's own language model (understand.js): "pull up my calendar and then notes" is two parts Jarvis does
  // itself. It is asked while they still speak, so its answer is there when the words are whole; what it cannot say plainly is for the agent.
  clearer(t, list) {
    if (!this.understand || t.agentRun) return list;
    const out = [];
    for (const p of list) {
      const i = out.length, own = this.plan(p.text, this.place(t, i));
      if (own || p.text.split(" ").length < 2) { out.push(p); continue; }
      const known = this.understand.peek(p.text), before = t.read?.at === i ? t.read : null;
      if (known === undefined) this.readOn(t, p.text);
      if (known && known.parts.every((k) => !k.plain || this.plan(k.text, this.place(t, i)))) {
        t.read = { at: i, words: p.text, parts: known.parts };
        out.push(...known.parts.map((k, n) => ({ ...p, text: k.text, over: p.over || n < known.parts.length - 1, ended: true, lost: false })));
      } else if (before && t.did[i]) {
        // More was said since it was read. What was done stays done, and the words after it are a part of their own: none may get lost.
        const now = plainText(p.text), then = plainText(before.words), more = now.startsWith(then) ? p.text.split(" ").slice(before.words.split(" ").length).join(" ").replace(/^(?:and|then|also|,)\s+(?:then\s+)?/i, "") : p.text;
        out.push(...before.parts.map((k) => ({ ...p, text: k.text, over: true, ended: true, lost: false })), ...(more.trim() ? [{ ...p, text: more }] : []));
      } else out.push(p);
    }
    return out;
  }

  // The agent began at part 3 of the words as they were *read*; cut by rule alone the same sentence may have one part. Counted from there, "write both
  // answers on a page" never reached it, and it answered without it (speak-early, 27 Dec 2026). So the parts before it stay as they were then, and what
  // it was given is found again by its first words.
  since(t, list) {
    const head = plainText(t.toldWords[0]).split(" ").slice(0, HEAD).join(" "), before = t.before ?? [];
    if (!head || plainText(list[t.from]?.text ?? "").startsWith(head)) return list;
    for (let i = list.length - 1; i >= 0; i--) {
      const at = ` ${plainText(list[i].text)} `.lastIndexOf(` ${head} `);
      if (at < 0) continue;
      const skip = plainText(list[i].text).slice(0, at).split(" ").filter(Boolean).length, all = list[i].text.split(" ");
      let from = 0;
      for (let n = 0; n < skip && from < all.length; from++) if (plainText(all[from])) n++;
      return [...before, { ...list[i], text: all.slice(from).join(" ") }, ...list.slice(i + 1)];
    }
    return list;
  }

  /** Did the end of the sentence reach the agent? */
  toldAll(t) { const end = plainText(t.text).split(" ").slice(-TAIL).join(" "); return !end || ` ${plainText(t.toldWords.join(" "))} `.includes(` ${end} `); }

  readOn(t, words) {
    if (t.reading === words) return;
    t.reading = words;
    this.understand.read(words).then((r) => {
      if (t.reading === words) t.reading = null;
      if (r && this.takes.get(t.id) === t && !t.final) this.heard(t.id, t.raw, { first: t.first, quiet: t.quiet });
    });
  }

  // A pause cut the sentence: "open the second story" … "then go back". What was begun is finished first, unless it hangs.
  afterLast() {
    const busy = this.latest?.idle;
    if (!busy) return Promise.resolve();
    let timer;
    return Promise.race([busy, new Promise((ok) => { timer = this.timers.setTimeout(ok, LAST_MS); timer?.unref?.(); })]).then(() => this.timers.clearTimeout(timer));
  }

  widen(list) { return widen(list, this.plan); }

  // The agent was given words that were heard wrong ("open the door"), and what they are now ("open the Downloads folder") needs no thought: as
  // long as it has done nothing, it goes, and the sentence goes on without it.
  better(t) {
    const p = t.agentRun && t.list[t.from];
    if (!p || same(p.text, t.toldWords[0]) || t.agentRun.stats?.tool_calls > 0 || !this.plan(p.text, this.place(t, t.from))) return;
    this.log(`voice live: no agent needed for "${p.text.slice(0, 50)}"`);
    t.speaking.end();
    t.agentRun.stop();
    t.agentRun = null;
  }

  // Parts in order: each one that is over is done; the last one once it has stood for a moment.
  go(t) {
    const last = t.list.length - 1;
    for (let i = 0; i <= last; i++) {
      const p = t.list[i], done = t.did[i];
      if (done && same(done.words, p.text)) continue;
      if (t.agentRun && i >= t.from) { if (p.over || t.final) this.tell(t, i); else this.later(t, i, t.quiet && !hangs(p.text) ? QUIET.think : p.ended ? THINK_MS : SLOW_MS); continue; }
      const plan = this.plan(p.text, this.place(t, i));
      if (done && plan && keyOf(plan.calls) === done.key) { done.words = p.text; continue; }
      if (done && !plan && !p.over && !t.final) return this.later(t, i, OPEN_MS); // "open Notes" … "open Notes fol"
      if (!p.over && !t.final) return this.later(t, i, this.hold(t, i, plan));
      if (!this.commit(t, i, plan)) return;
    }
  }

  // How long the last part has to stand. The recogniser puts a full stop where the words sound finished, and guesses at the edge: a word
  // it heard a moment ago ("open Notes and open Notes") is often the next one not heard yet.
  hold(t, i, plan) {
    const p = t.list[i], guess = p.lost || /\s\p{L}[.,]?$/u.test(p.text) || (i > 0 && same(p.text, t.list[i - 1].text));
    if (hangs(p.text) || !/\s/.test(p.text.trim())) return SLOW_MS; // one word, "play", is mostly the start of more
    if (guess) return t.quiet ? QUIET.guess : SLOW_MS;
    if (!t.quiet && plan?.calls.some((c) => c.name === "show_app") && NAME_GOES_ON.test(p.text)) return SLOW_MS;
    if (t.quiet) return !plan ? QUIET.think : plan.calls.some((c) => PRESSES.has(c.name)) ? QUIET.press : plan.ends ? QUIET.ends : p.ended ? QUIET.hold : QUIET.open;
    if (!p.ended) return plan && !plan.ends ? OPEN_MS : SLOW_MS;
    if (t.twice) return HOLD_MS; // heard the same way twice
    return plan ? (plan.ends ? SURE_MS : HOLD_MS) : SURE_MS; // "search for the Sharp" was the start of "piano music"
  }

  later(t, i, ms) {
    this.timers.clearTimeout(t.timer);
    t.timer = this.timers.setTimeout(() => {
      const p = t.list?.[i];
      if (!p || this.takes.get(t.id) !== t || t.final) return;
      if (t.agentRun && i >= t.from) return void this.tell(t, i);
      if (hangs(p.text) || LONE.test(p.text)) return;
      const plan = this.plan(p.text, this.place(t, i));
      if (plan?.calls.some(sweeps)) return; // it waits for the end of the sentence, which commits it (go)
      this.commit(t, i, plan);
    }, ms);
    t.timer?.unref?.();
  }

  /** Where the sentence has got to before part i: the site or app of the last part done. After a pause it goes on from there: "… and search for maps". */
  place(t, i) { return t.did.slice(0, i).reduce((at, d) => ({ ...at, ...d.at, old: false }), this.where && this.now() - this.where.time < PLACE_MS ? { ...this.where.at, old: !/^\W*(?:and|then|also)\b/i.test(t.text) } : {}); }

  // Does part i. False when nothing after it may start: it waits for the end of the sentence, or for the agent.
  commit(t, i, plan) {
    const p = t.list[i];
    if (i > t.did.length) return false;
    if (isLong(plan?.calls)) return false; // a game goes on for minutes: a request of its own once the sentence is over, which "stop" can end (long.js)
    const light = plan?.calls.every((c) => LIGHT.has(c.name));
    if ((plan?.whole || WEIGHTY.test(p.text)) && plan && !t.did[i] && !light) return false; // prepared by nothing: a plain command takes no time once the sentence is over
    if (plan && !light && dictates(p.text)) return false; // the words to write are still coming
    if (!plan) return this.think(t, i);
    if (plan.calls.length === 1 && /^(?:web_go|show_app)$/.test(plan.calls[0].name) && !t.did[i] && this.ahead?.covers(t, p.text)) { t.did[i] = { words: p.text, key: keyOf(plan.calls), at: plan.at, calls: [], result: { ok: true, text: "Done." } }; return true; }
    const was = t.did[i];
    // Another address in the same tab takes the place of the first: closing that tab before would only flicker.
    const again = was && [was.calls, plan.calls].every((c) => c.length === 1 && c[0].name === "web_go");
    const early = !p.over && !t.final && !t.quiet; // "click start" may still become "click start page" or "click styles"
    const d = { words: p.text, key: keyOf(plan.calls), at: plan.at, calls: early && plan.calls.some((c) => c.name === "press_here") ? plan.calls.map((c) => (c.name === "press_here" ? { ...c, args: { ...c.args, early } } : c)) : again ? [{ name: "web_go", args: { ...plan.calls[0].args, tab: "same" } }] : plan.calls };
    if (was && !again) this.takeBack(t, was);
    if (again || (was && t.broken === i + 1)) t.broken = 0;
    t.did[i] = d;
    this.log(`voice live: "${p.text.slice(0, 50)}"${was ? " (put right)" : ""}`);
    t.idle = t.idle.then(async () => { if (d.gone || t.broken) return; d.result = await this.act(d.calls, p.text).catch((e) => ({ ok: false, text: e.message })); if (!d.result.ok && !d.gone && d.result.text?.includes(HALF_SAID)) return void this.waits(t, i, d); if (!d.result.ok && !d.gone) { t.broken = i + 1; this.log(`voice live: part ${i + 1} not done: ${String(d.result.text).slice(0, 120)}`); } });
    return true;
  }

  // The name was perhaps not said to its end: this part counts as not begun, and is done once the voice is quiet.
  waits(t, i, d) {
    if (t.did[i] !== d) return;
    t.did.length = i;
    if (t.quiet || t.list[i]?.over) this.go(t); else this.later(t, i, SLOW_MS);
  }

  // From here on somebody has to think: the agent gets the words now, and what is said next as it comes.
  think(t, i) {
    const p = t.list[i];
    if (t.agentRun || !(asks(p.text) || tells(p.text)) || p.text.split(" ").length < 3 || onlyBegun(p.text)) return false;
    if (!t.final && i === t.list.length - 1 && announced(p.text)) return false; // what it is to say comes now
    if (t.reading === p.text && !p.waited) { p.waited = true; this.later(t, i, READ_MS); return false; } // about to be known: often nobody has to think
    let open;
    const speaking = { open: true, over: new Promise((ok) => (open = ok)) };
    speaking.end = () => { speaking.open = false; open(); };
    const run = this.agent(p.text, { live: this.noteOf(t), speaking, after: t.idle, first: t.first });
    if (!run) return false;
    Object.assign(t, { agentRun: run, speaking, from: i, before: t.list.slice(0, i), told: i + 1, toldWords: [p.text] });
    this.log(`voice live: the agent begins with "${p.text.slice(0, 50)}"`);
    return true;
  }

  // A part for the agent that is at work already: new words, or other words for a part it has been told.
  tell(t, i) {
    const p = t.list[i], k = i - t.from, had = t.toldWords[k];
    if (had && same(had, p.text)) return;
    if (k > t.toldWords.length || (!had && p.text.split(" ").length < 2)) return;
    // Until the end only what is new: a name heard another way each time is put right once.
    const more = had && !t.final ? goesOn(had, p.text) : null;
    if (more === "") return;
    t.toldWords[k] = more ? `${had} ${more}` : p.text;
    const words = more ? `The user goes on: … ${more}` : had ? `The user goes on. Not “${had}” but: ${p.text}` : `The user goes on: ${p.text}`;
    t.agentRun.steer?.([this.ahead?.note(t, { fresh: true }), words].filter(Boolean).join("\n"), undefined, { soft: true });
  }

  /** "No wait": what was done beyond the first `n` parts is taken back, the last one first. */
  shorten(t, n) {
    while (t.did.length > n) this.takeBack(t, t.did.pop());
    if (t.agentRun && n <= t.from) { t.agentRun.stop(); t.speaking.end(); t.agentRun = null; }
  }
  takeBack(t, d) {
    d.gone = true;
    t.broken = 0;
    t.idle = t.idle.then(async () => { if (!d.result?.ok) return; await d.result.undo?.(); this.log(`voice live: took back "${d.words.slice(0, 50)}"`); }).catch((e) => this.log(`voice live: not taken back: ${e.message}`));
  }

  /** Some of this text was begun already. */
  has(text) { const said = plainText(clean(text)); return [...this.takes.values()].some((t) => this.begun(t) && plainText(t.text) === said); }
  begun(t) { return t.did.length > 0 || !!t.agentRun || !!this.ahead?.some(t); }

  /** The take was thrown away (Esc). */
  drop(take) {
    const t = this.takes.get(take);
    if (!t) return;
    this.timers.clearTimeout(t.timer);
    this.takes.delete(take);
    this.ahead?.drop(t);
    this.shorten(t, t.kept ?? 0); // what the sentence before it had done stays
  }

  /** Words that turned out to be others talking: what was begun of them, without the name, is taken back. */
  unsaid(text) { const said = plainText(clean(text)); for (const [k, t] of [...this.takes]) if (!t.first && plainText(t.text) === said) this.drop(k); }

  // For the agent: what is done already, read when it is told, not when it is asked for.
  noteOf(t) { return () => { const ok = t.did.filter((d) => d.result?.ok), bad = t.did.filter((d) => d.result && !d.result.ok); return [ok.length && `Done already, while the user was still speaking (do not do it again): ${ok.map((d) => d.words).join("; ")}.`, bad.length && `Tried and not done: ${bad.map((d) => `${d.words} (${d.result.text})`).join("; ")}. Do it as well, first.`, this.ahead?.note(t)].filter(Boolean).join(" "); }; }

  // "Open Calculator" was done, and the sentence went on with words that make no part of their own ("… and at 12 and 44"): they are still to do.
  grown(t, end) {
    const i = t.did.length - 1, now = t.list[i]?.text;
    if (!now || same(end.words, now) || this.plan(now, this.place(t, i))) return null;
    const had = plainText(end.words), more = plainText(now).startsWith(had) ? plainText(now).slice(had.length).trim().replace(/^(?:(?:and|then|also)\s+)+/, "") : now;
    return more.split(" ").filter((w) => w && !SAYS_NOTHING.has(w)).length ? more : null;
  }

  /** The whole sentence has come: { did, rest, idle, note, verdict, agentRun } when some of it was done meanwhile, else null. */
  settle(text) {
    const said = plainText(clean(text)), start = said.split(" ").slice(0, 3).join(" ");
    const t = [...this.takes.values()].reverse().find((x) => this.begun(x) && (plainText(x.text) === said || plainText(x.text).startsWith(start)));
    if (!t) return null;
    this.heard(t.id, text, { first: true, final: true });
    this.timers.clearTimeout(t.timer);
    this.takes.delete(t.id);
    if (t.agentRun?.result) { // it was over before the sentence was: what it did not hear is still to do
      t.speaking.end();
      return { rest: text, did: t.did.map((d) => d.words), idle: t.idle, note: () => [this.noteOf(t)(), `Begun while the user was still speaking, and over already: ${t.toldWords.join("; ")}.`].filter(Boolean).join("\n") };
    }
    if (t.agentRun) {
      const opened = this.ahead?.note(t, { fresh: true });
      if (opened) t.agentRun.steer?.(opened, undefined, { soft: true });
      if (!this.toldAll(t)) { this.log("voice live: the agent gets the whole sentence"); t.agentRun.steer?.(`The sentence is over. This is all of it: “${text}”. A part of it had not reached you: do what is not done yet.`, undefined, { soft: true }); }
      t.speaking.end();
      return { agentRun: t.agentRun };
    }
    if (!t.did.length) return this.ahead?.some(t) ? { rest: text, did: [], idle: t.ahead.idle, note: this.noteOf(t) } : null;
    this.where = { at: this.place(t, t.did.length), time: this.now() };
    const end = t.did.at(-1), there = end.calls.length === 1 && end.calls[0].name === "web_go" ? end.calls[0].args.url : null; // the page is looked at once, at the end
    if (there) t.idle = t.idle.then(async () => { if (end.result?.ok) end.result = { ...end.result, ...await this.act([{ name: "web_there", args: { url: there } }], end.words), undo: end.result.undo }; }).catch(() => {});
    this.last = t.did.length === t.list.length ? { text: t.join ? t.list.map((p) => p.text).join(", ") : t.text, did: t.did, at: this.now() } : null;
    const rest = [this.grown(t, end), ...t.list.slice(t.did.length).map((p) => p.text)].filter(Boolean).join(", then ");
    return { rest, did: t.did.map((d) => d.words), idle: t.idle, note: this.noteOf(t), verdict: () => { const bad = t.did.find((d) => d.result && !d.result.ok); return bad ? { ok: false, text: bad.result.text } : { ok: true, text: allOpen(t.did) ?? t.did.map((d) => d.result?.text).filter(Boolean).at(-1) ?? "Done." }; } };
  }
}

/** "Open Notes and Calendar": both are named in the answer, not only the last. */
function allOpen(did) {
  const calls = did.flatMap((d) => d.calls), names = [...new Set(calls.map((c) => c.args?.app))];
  return names.length > 1 && calls.every((c) => c.name === "show_app" && c.args.app !== "browser") ? `${names.slice(0, -1).join(", ")} and ${names.at(-1)} are open.` : null;
}
