// Whose voice is it? People near the Mac talk on while its user speaks to Jarvis: their words were read as the user's, and as long as they
// talked the user's sentence was never "over" (27 Dec 2026: two requests without any reaction). The voice whose words Jarvis carried out is the
// user's of this conversation. Two pieces of sound in a row that are plainly not that voice are somebody else: they count as quiet, and are
// silenced before the words are read. What is uncertain or too short to tell stays in. Another person comes in by saying "Jarvis".
// A voiceprint (192 numbers) is kept in memory only, never on disk and never sent. Measured on 26 real people: no piece of the user's own
// voice lost, about nine of ten pieces of other people noticed (Notes/Voiceprint.md).
import { isCalled, saysOwn } from "./called.js";
import { AVERAGE } from "./average-voice.js";

const RATE = 16000;
export const PIECE = 2 * RATE, STEP = RATE / 4;
const VOICED = 0.6;            // of a piece has to be voice, else it says nothing about whose
const LOWEST = 0.2, HIGHEST = 0.35, SHARE = 0.4; // below this likeness it is somebody else: a share of how alike the user's own pieces are
const HARDLY = 0.08;
// A short question in the middle of somebody else's talk never fills two seconds. While others talk, the last second is looked at too: 87 % of the
// user's own seconds are this alike, 1 % of other people's.
const SECOND = RATE, SURE = 0.3, HOLDS = 0.75 * RATE;
// A voice is only taken for one of an earlier conversation when it is far more alike than two people ever were (0.41), twice in a row; and until this
// conversation has shown whose it is, only what is plainly a stranger is silenced. 27 Dec 2026: another voice was taken for the last one, and
// whole pieces of its sentences were cut out.
const KNOWN = 0.62;
const ALIKE = 0.45;            // from here it is surely the same person
const NEAR = RATE / 2;         // pieces whose middle is this near to a moment tell whose moment it is
const PAUSE = 0.6 * RATE;      // after a pause anybody may be speaking: a short "stop" is never held back
const AFTER_CALL = 3.5 * RATE, AGAIN = 10 * RATE, SHORTLY = 2.5 * RATE; // so much speech after "Hey Jarvis" the voice tells who called; the same call is read many times
const ANEW = 2 * RATE;         // a call that begins this much later is another one: two people within ten seconds, the second was left out (31 Dec 2026)
const KEEP = 40 * RATE, POOL = 40, PEOPLE = 5, LATELY = 6;
const NAMED = /\b(?:jarvis|jarviss?|jervis|charvis|travis|jarves)\b/i;

const unit = (v) => { const n = Math.hypot(...v) || 1; return v.map((x) => x / n); };
const centred = (v) => unit(Array.from(v, (x, i) => x - AVERAGE[i]));
export const likeness = (a, b) => a.reduce((n, x, i) => n + x * b[i], 0);
const middle = (all) => unit(all[0].map((_, i) => all.reduce((n, v) => n + v[i], 0)));
const words = (s) => String(s ?? "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();

/** One person: pieces of their voice, their middle, and below which likeness a piece is not theirs. */
export function person(pieces) {
  const own = middle(pieces);
  const level = pieces.length < 2 ? 0.5 : pieces.reduce((n, v, i) => n + likeness(v, middle(pieces.filter((_, j) => j !== i))), 0) / pieces.length;
  return { pieces, own, limit: Math.min(HIGHEST, Math.max(LOWEST, SHARE * level)) };
}

/** The people of earlier conversations, newest first: known again from their first two seconds. */
export class Known {
  constructor() { this.people = []; }
  find(...pieces) { return this.people.find((p) => pieces.every((v) => likeness(v, p.own) >= KNOWN)) ?? null; }
  keep(p, was) { this.people = [p, ...this.people.filter((x) => x !== was && x !== p && likeness(x.own, p.own) < ALIKE)].slice(0, PEOPLE); }
}

export class Whose {
  /** `print(samples)` -> a promise of a voiceprint, or null; `known`: people met before. */
  constructor({ print, known = new Known(), log = () => {} }) {
    Object.assign(this, { print, known, log });
    this.at = 0; this.ring = new Float32Array(0); this.voiced = []; this.since = 0; this.still = 0;
    this.heard = []; this.own = []; this.under = new Set(); this.lately = []; this.user = null; this.low = 0; this.fresh = 0; this.mine = -Infinity;
    this.called = -Infinity; this.callBegan = -Infinity; this.answered = false; this.spokenSince = 0; this.sure = false; // whose conversation this is was shown by a request that is carried out, not only by a likeness
  }

  get limit() { return this.sure ? this.user.limit : LOWEST; }

  /** Somebody else is speaking just now. */
  get other() { return this.low >= 2 && this.at - this.mine > HOLDS; }

  /** One window of sound, and whether it holds a voice; answers whether it holds the user's (or one not known yet). */
  feed(window, voice) {
    this.at += window.length;
    const ring = new Float32Array(Math.min(PIECE, this.ring.length + window.length));
    const old = this.ring.subarray(Math.max(0, this.ring.length + window.length - PIECE));
    ring.set(old); ring.set(window, old.length); this.ring = ring;
    this.voiced.push(voice); if (this.voiced.length > PIECE / window.length) this.voiced.shift();
    this.still = voice ? 0 : this.still + window.length;
    if (voice) this.spokenSince += window.length;
    if (this.still >= PAUSE) { this.low = 0; this.fresh = this.at; }
    this.since += window.length;
    if (voice && this.since >= STEP && ring.length === PIECE && this.voiced.filter(Boolean).length >= VOICED * this.voiced.length) {
      this.since = 0;
      this.look(ring.slice(), this.at);
      if (this.low >= 1) this.look(ring.slice(-SECOND), this.at, true);
    }
    return voice && !this.other;
  }

  look(samples, to, short = false) {
    const p = this.print(samples).then((raw) => {
      if (!raw?.length) return;
      const v = centred(raw);
      if (short) {
        if (this.user && likeness(v, this.user.own) >= Math.max(SURE, this.limit + HARDLY)) { this.mine = Math.max(this.mine, to); this.own.push({ from: to - samples.length, to }); if (this.own.length > 160) this.own.shift(); }
        return;
      }
      this.heard.push({ from: to - samples.length, to, v });
      while (this.heard.length && this.heard[0].to < this.at - KEEP) this.heard.shift();
      if (!this.user && this.heard.length > 1) { const one = this.known.find(v, this.heard.at(-2).v); if (one) { this.user = one; this.log("a voice known from before"); } }
      const like = this.user ? likeness(v, this.user.own) : 0;
      if (this.user && to > this.fresh && !this.handedOver(like)) this.low = this.count(like);
    }, () => {}).finally(() => this.under.delete(p));
    this.under.add(p);
  }

  /** Two pieces in a row that are plainly not the user, or three that hardly are. */
  count(like) { return like < this.limit ? this.low + 1 : like < this.limit + HARDLY ? this.low + 0.67 : 0; }

  /** `samples`, which began at `from`, without what somebody else said: { samples, theirs: the share of others, 0 to 1 }. */
  async only(samples, from) {
    if (this.under.size) await Promise.all(this.under);
    if (!this.user) return { samples, theirs: 0 };
    const pieces = this.heard.filter((h) => h.to > from && h.from < from + samples.length).map((h) => ({ ...h, like: likeness(h.v, this.user.own) }));
    if (!pieces.some((h) => h.like < this.limit)) return { samples, theirs: 0 };
    const out = samples.slice();
    let theirs = 0, known = 0;
    for (let i = 0; i < out.length; i += STEP) {
      const mid = from + i + STEP / 2, over = pieces.filter((h) => h.from <= mid && h.to >= mid), near = over.filter((h) => Math.abs((h.from + h.to) / 2 - mid) <= NEAR), ask = near.length ? near : over;
      if (!ask.length) continue;
      if (this.own.some((h) => h.from <= mid && h.to >= mid)) { known += 1; continue; }
      known += 1;
      if (ask.every((h) => h.like < this.limit)) { out.fill(0, i, i + STEP); theirs += 1; }
    }
    return { samples: theirs ? out : samples, theirs: known ? theirs / known : 0 };
  }

  /** The words of an utterance were read: kept for a moment, until it is known whether they were meant for Jarvis. */
  read(text, from, to) { if (words(text)) this.lately = [...this.lately, { text: words(text), from, to }].slice(-LATELY); }

  /** `text` was a request that Jarvis carries out: whoever said it is the user of this conversation. */
  async meant(text) {
    const t = words(text), one = this.lately.findLast((u) => u.text === t || (u.text.length > 8 && t.includes(u.text)) || (t.length > 8 && u.text.includes(t)));
    if (!one) return;
    if (this.under.size) await Promise.all(this.under);
    const said = this.heard.filter((h) => h.from >= one.from - RATE / 2 && h.to <= one.to + RATE / 2).map((h) => h.v);
    if (!said.length) return;
    const was = this.user;
    const like = was ? said.map((v) => likeness(v, was.own)).sort((a, b) => a - b)[said.length >> 1] : 0, same = was && like >= ALIKE;
    if (was && this.sure && !same && !Whose.named(one.text)) return; // not the user, and not called by name: nothing to learn from
    const seed = same ? was.own : said[0], more = said.filter((v) => likeness(v, seed) >= ALIKE);
    if (!more.length) return;
    this.user = person([...(same ? was.pieces : []), ...more].slice(-POOL));
    this.known.keep(this.user, same ? was : null);
    this.sure = true;
    if (!same) { this.low = 0; this.log(was ? "another voice, called by name" : "the voice of this conversation"); }
  }

  /** "Hey Jarvis" was heard while a conversation is open. When what follows is another voice, the conversation is theirs from now on: a goodbye had
   *  not been understood, and the next person's whole request was silenced as a stranger's (27 Dec 2026, r8 tea). */
  calledBy(from = -Infinity) {
    const again = this.at - this.called <= AGAIN && !(from > this.callBegan + ANEW); // the same call, read once more
    if (!this.user || again) return;
    this.called = this.at; this.callBegan = from; this.answered = false; this.spokenSince = 0;
  }

  /** The voice right after the call is not the user's: they are another one. True when that was so. Hardly alike is enough here: such a caller was
   *  counted as a stranger little by little, never became the user, and the end of the sentence was silenced ("... for no five", 31 Dec 2026). The
   *  time is counted in speech, so a pause after the name takes nothing from it. Once the user's own voice has answered, their call is over. */
  handedOver(like) {
    if (this.at - this.called > AGAIN) return false;
    if (like >= ALIKE) this.answered = true; // surely the same person; "not plainly another" was enough before, and half of a caller's request was thrown away (1 Jan 2027)
    if (this.answered || (this.spokenSince <= AFTER_CALL && this.low < (like < this.limit ? 1 : 0.67))) return false;
    return this.handOver();
  }

  handOver() {
    this.user = null; this.sure = false; this.low = 0; this.called = -Infinity;
    this.log("somebody else called");
    return true;
  }

  /** An utterance that began at `from`, right after "Hey Jarvis", and is all in another voice: a short question ends before two pieces of it could show
   *  whose it is, and it was left out ("How much battery do I have left?", 30 Dec 2026). It is the caller's, and so is the conversation now. */
  answersCall(from) { return from >= this.called - RATE && from <= this.called + SHORTLY && this.handOver(); }

  /** Words of somebody else count when they call Jarvis by its name. */
  static named(text) { return NAMED.test(String(text ?? "")) || saysOwn(text) || isCalled(text); }
}
