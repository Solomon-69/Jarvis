// Live words from a model that only reads whole utterances (Parakeet, Whisper, SenseVoice). The audio since the speaker began is kept and
// read again every little while, so the words appear as they are said; the moment the voice falls quiet all of it is read once more and
// marked settled: nothing is missing, and the app may act on it without waiting for the utterance to be over. If the speaker goes on, the
// same utterance goes on, read as one piece, which is also more often right than pieces cut at each breath.
const RATE = 16000;
const PREROLL_S = 0.35;     // kept from before the voice was noticed: a soft first sound
const EVERY_S = 0.3;        // new audio before the words are read again
const OVER_S = 0.9;         // quiet that ends the utterance
const LONG_S = 18, MOST_S = 26; // a long one ends at its next breath, or at the latest here

export class Spoken {
  /** `decode(samples)` -> text; `result(text, { final, settled })`; `clock()` in ms. */
  constructor({ decode, result, clock = () => performance.now() }) { Object.assign(this, { decode, result, clock }); this.count = 0; this.idle(); this.before = new Float32Array(0); }

  idle() { this.parts = []; this.length = 0; this.speaking = false; this.quiet = 0; this.unread = 0; this.settled = false; this.settledTo = 0; this.ends = new Map(); this.text = ""; this.busyUntil = 0; }

  audio() { const all = new Float32Array(this.length); let at = 0; for (const p of this.parts) { all.set(p, at); at += p.length; } this.parts = [all]; return all; }

  /** One window of audio; `voice`: the detector hears a voice (it holds on for a moment after the last sound). */
  feed(samples, voice) {
    if (!this.speaking) {
      if (!voice) { const joined = new Float32Array(this.before.length + samples.length); joined.set(this.before); joined.set(samples, this.before.length); this.before = joined.slice(-Math.round(PREROLL_S * RATE)); return; }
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
      if (this.unread >= EVERY_S * RATE && this.clock() >= this.busyUntil) this.read(false);
      return;
    }
    this.quiet += samples.length;
    if (!this.settled) { this.settled = true; this.settledTo = this.length; this.ends.set(++this.count, this.length); this.read(true); if (this.length > LONG_S * RATE) return this.end(); }
    if (this.quiet >= OVER_S * RATE) this.end();
  }

  read(settled) {
    const from = this.clock(), text = this.decode(this.audio()).trim(), took = this.clock() - from;
    this.unread = 0; this.busyUntil = this.clock() + took;
    if (!text && !settled) return;
    if (settled || text !== this.text) { this.text = text; this.result(text, { settled, ...(settled && { count: this.count }) }); }
  }

  /** The utterance is over: its words, whole. Nothing is said about a noise without words but that it is over. */
  end() {
    if (!this.settled) this.read(true);
    const text = this.text;
    this.idle();
    this.result(text, { final: true });
  }

  /**
   * The app took the settled words, those of settling `count` (the newest when it does not say). What was said since begins a new utterance:
   * also when the voice has fallen quiet again meanwhile. Those words were thrown away before, with "go to Reddit" in them.
   */
  taken(count) {
    if (!this.speaking) return;
    const to = this.ends.get(count) ?? this.settledTo, more = this.settled && to < this.settledTo, goesOn = !this.settled || more, rest = this.audio().slice(to), quiet = this.quiet;
    this.idle();
    if (!goesOn) { this.before = rest.slice(-Math.round(PREROLL_S * RATE)); return; }
    this.speaking = true;
    this.parts = [rest]; this.length = rest.length;
    if (more) { this.quiet = quiet; this.settled = true; this.settledTo = this.length; this.ends.set(++this.count, this.length); this.read(true); }
  }

  /** The microphone closed. */
  close() { if (this.speaking) this.end(); }
}
