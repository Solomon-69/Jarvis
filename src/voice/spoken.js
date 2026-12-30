// Live words from a model that only reads whole utterances (Parakeet, Whisper, SenseVoice). The audio since the speaker began is kept and
// read again every little while, so the words appear as they are said; the moment the voice falls quiet all of it is read once more and
// marked settled: nothing is missing, and the app may act on it without waiting for the utterance to be over. If the speaker goes on, the
// same utterance goes on, read as one piece, which is also more often right than pieces cut at each breath.
const RATE = 16000;
const PREROLL_S = 0.9;      // kept from before the voice was noticed: a soft first word, or one said over the end of the last
const EVERY_S = 0.3;        // new audio before the words are read again
const OVER_S = 0.9;         // quiet that ends the utterance
const ENDINGS = /(\.[a-z]{2,4})\1+(?![a-z0-9-])/gi; // "humanbenchmark.com.com.com.com": a model that stutters (27 Dec 2026)
const LONG_S = 18, MOST_S = 26; // a long one ends at its next breath, or at the latest here

const LATELY = 6, FRONT = 2; // so many live readings are remembered, and so many first words may be given back
const wordsOf = (s) => String(s).toLowerCase().replace(/[^\p{L}\p{N}']+/gu, " ").trim().split(" ").filter(Boolean);

/** The last reading, with the quiet behind it, sometimes drops the first word that was read a moment before ("Which app is in front?" became "app is in
 *  front.", 3 of 321 spoken requests, 30 Dec 2026): the same words with one or two more before them are taken instead. */
export function withStart(text, live) {
  const now = wordsOf(text);
  if (!now.length) return text;
  return live.findLast((l) => { const w = wordsOf(l), k = w.length - now.length; return k >= 1 && k <= FRONT && now.every((x, i) => x === w[i + k]); }) ?? text;
}

export class Spoken {
  /** `decode(samples)` -> text, or a promise of it (a recogniser of its own process: meanwhile the listening goes on); `result(text, { final, settled })`; `clock()` in ms. */
  // `reads`: told when the voice fell quiet and its words are being read, which takes longer than the pause on a busy computer.
  constructor({ decode, result, reads = null, clock = () => performance.now(), every = EVERY_S, runUp = () => PREROLL_S }) { Object.assign(this, { decode, result, reads, clock, every, runUp }); this.at = 0; this.count = 0; this.gen = 0; this.late = null; this.idle(); this.before = new Float32Array(0); }

  idle() { this.gen += 1; this.live = []; this.reading = null; this.again = null; this.parts = []; this.length = 0; this.speaking = false; this.quiet = 0; this.unread = 0; this.settled = false; this.settledTo = 0; this.ends = new Map(); this.text = ""; this.busyUntil = 0; }

  audio() { const all = new Float32Array(this.length); let at = 0; for (const p of this.parts) { all.set(p, at); at += p.length; } this.parts = [all]; return all; }

  /** One window of audio; `voice`: the detector hears a voice (it holds on for a moment after the last sound). */
  feed(samples, voice) {
    if (this.late) return void this.late.push([samples.slice(), voice]); // the last words of the utterance before are still being read
    this.at += samples.length;
    if (!this.speaking) {
      if (!voice) { const joined = new Float32Array(this.before.length + samples.length); joined.set(this.before); joined.set(samples, this.before.length); this.before = joined.slice(-Math.round(this.runUp() * RATE)); return; }
      this.idle();
      this.speaking = true;
      this.parts = [this.before]; this.length = this.before.length; this.before = new Float32Array(0);
      this.result("…", {});
    }
    this.parts.push(samples.slice()); this.length += samples.length; this.unread += samples.length;
    if (voice) {
      this.quiet = 0; this.settled = false;
      if (this.length > MOST_S * RATE) return this.end();
      // A slow computer reads less often: reading never takes more than half of the time.
      if (this.unread >= this.every * RATE && this.clock() >= this.busyUntil) this.read(false);
      return;
    }
    this.quiet += samples.length;
    if (!this.settled) { this.settled = true; this.settledTo = this.length; this.ends.set(++this.count, this.length); this.reads?.(); this.read(true); if (this.length > LONG_S * RATE) return this.end(); }
    if (this.quiet >= OVER_S * RATE) this.end();
  }

  read(settled) {
    if (this.reading) { this.again = { settled: settled || !!this.again?.settled }; return; }
    const from = this.clock(), count = this.count, gen = this.gen, out = this.decode(this.audio(), { settled, from: this.at - this.length });
    this.unread = 0;
    if (typeof out?.then !== "function") return this.got(out, settled, count, this.clock() - from);
    this.reading = out.then((text) => text, () => this.text).then((text) => {
      if (gen !== this.gen) return; // that utterance is over, or its words were taken
      this.reading = null;
      this.got(text, settled, count, 0); // the reading takes nothing from the listening
      const again = this.again; this.again = null;
      if (again && this.speaking) this.read(again.settled && this.settled);
    });
  }

  got(raw, settled, count, took) {
    let text = String(raw ?? "").trim().replace(ENDINGS, "$1"); const whole = settled && this.settled && count === this.count; // the voice may have gone on meanwhile
    this.busyUntil = this.clock() + took;
    if (!text && !settled) return;
    if (!settled) this.live = [...this.live, text].slice(-LATELY); else text = withStart(text, this.live);
    if (whole || text !== this.text) { this.text = text; this.result(text, { settled: whole, ...(whole && { count }) }); }
  }

  /** The utterance is over: its words, whole. Nothing is said about a noise without words but that it is over. */
  end() {
    if (!this.settled) { this.settled = true; this.read(true); }
    if (this.reading) return this.endLater();
    // The quiet after the last word belongs to what comes next: the detector notices a voice a moment late, and who paused for a second after "Hey Jarvis"
    // lost the first word ("Play GeoGuessr" was read as "G guesser", 30 Dec 2026).
    const text = this.text, quiet = this.quiet ? this.audio().slice(this.settledTo).slice(-Math.round(this.runUp() * RATE)) : null;
    this.idle();
    if (quiet) this.before = quiet;
    this.result(text, { final: true });
  }

  // The utterance is over, but its words are still being read: what is heard meanwhile waits its turn.
  endLater() {
    const late = (this.late = []), gen = this.gen;
    const over = () => {
      if (this.gen === gen && this.reading) return void this.reading.then(over); // the last words, after a reading that had begun before
      this.late = null;
      if (this.gen === gen) this.end();
      for (const [s, v] of late) this.feed(s, v);
    };
    this.reading.then(over);
  }

  /**
   * The app took the settled words, those of settling `count` (the newest when it does not say). What was said since begins a new utterance:
   * also when the voice has fallen quiet again meanwhile. Those words were thrown away before, with "go to Reddit" in them.
   */
  taken(count) {
    if (!this.speaking) return;
    const to = this.ends.get(count) ?? this.settledTo, more = this.settled && to < this.settledTo, goesOn = !this.settled || more, rest = this.audio().slice(to), quiet = this.quiet;
    this.idle();
    if (!goesOn) { this.before = rest.slice(-Math.round(this.runUp() * RATE)); return; }
    this.speaking = true;
    this.parts = [rest]; this.length = rest.length;
    if (more) { this.quiet = quiet; this.settled = true; this.settledTo = this.length; this.ends.set(++this.count, this.length); this.read(true); }
  }

  /** The microphone closed: resolves when the last words have been said. */
  async close() {
    if (this.speaking) this.end();
    while (this.reading || this.late) await (this.reading ?? Promise.resolve());
  }
}
