// The clock of a round, which does not depend on the AI (Solomon's other Mac, 29 Dec 2026: three minutes of looking round and never a guess, then
// one in the Pacific). Every step may bring the best guess so far, {best: [lat, lon]}; when a round's time is up and the AI is still thinking,
// that guess is given, and the AI's next step gets the result and the next round. Never a pin without coordinates; nothing after the request is over.
// While the AI has named no place yet, the one who talks is asked for one from the round's pictures (`ask`), early enough that it is there in time.
// "Guess", said by the user, gives the best guess at once (`hurry`).
/** Going for 5,000: the best spot is taken then, so that a round stays under a minute. With 170 s of looking there were 0 full rounds of 10, with about 80 s
 * 5 of 10 (saved rounds, 29 Dec 2026); a fast player needs 20 s. */
export const CAREFUL_MS = 46_000;
const ROUND_MS = Number(process.env.JARVIS_ROUND_MS) || 60_000, ASK_AT = 0.6, AGAIN_MS = 1500;
const clocks = new WeakMap();
const FIRST = "(?:ok|okay|and|just|now|please|hey|jarvis|come on|go on)", LAST = "(?:now|please|already|jarvis)";
const GUESS = new RegExp(`^(?:${FIRST} )*(?:guess|guess it|guess here|(?:make|take|place|give) (?:a|the|your) (?:best )?guess|hurry(?: up)?)(?: ${LAST})*$`);
/** Words that mean nothing but "guess now". */
export const guessNow = (text) => GUESS.test(String(text ?? "").toLowerCase().replace(/[^\p{L}\p{N}']+/gu, " ").trim());
/** The likeliest place in an answer of the one who talks: "48.1, 2.2", or null. */
export function placeIn(answer) {
  const m = /(?<![\d.])(-?\d{1,2}(?:\.\d+)?)\s*,\s*(-?\d{1,3}(?:\.\d+)?)/.exec(String(answer ?? ""));
  const at = m && [Number(m[1]), Number(m[2])];
  return at && Math.abs(at[0]) <= 90 && Math.abs(at[1]) <= 180 ? at : null;
}

export class Clock {
  constructor({ now = Date.now, limit = ROUND_MS } = {}) { Object.assign(this, { now, limit, from: 0, best: null, given: null, timer: null, pictures: [], asked: false, hurried: false, check: null }); }

  /** A new round is open. */
  round(pictures = []) { Object.assign(this, { from: this.now(), best: null, pictures, asked: false, hurried: false }); }
  /** The guess of the round is given: nothing is left to give. */
  done() { this.from = 0; this.hurried = false; }
  /** "Guess": the best guess is given at once, or as soon as there is one. False when no round is open. */
  hurry() {
    if (!this.from || this.given) return false;
    this.hurried = true;
    this.check?.();
    return true;
  }
  get up() { return !!this.from && (this.hurried || this.now() - this.from >= this.span); }
  get span() { return this.slow ? CAREFUL_MS : this.limit; }

  /** A step begins. Returns the result of a guess the clock gave meanwhile, else null. */
  async begin(best) {
    clearTimeout(this.timer);
    this.check = null;
    if (Array.isArray(best) && best.length === 2 && best.every((v) => Number.isFinite(Number(v)) && String(v).trim() !== "")) this.best = best.map(Number);
    const why = this.hurried ? "the user said \"guess\"" : "the time of the round was up";
    if (!this.given) return null;
    const r = await this.given.catch((e) => ({ text: `error: ${e.message}` }));
    this.given = null;
    if (/^error/.test(r.text)) { this.from = this.givenFrom; return null; } // the clock goes on: the guess is tried again after this step
    if (r.round) this.round(r.images); else this.done();
    return { ...r, text: r.text.replace(/^ok: /, `ok: ${why}, so your best guess was given for you; what you wanted to do now was for that round and was not done. `) };
  }

  /** A step has ended: from now on the AI thinks. `give(pin)` sets the pin and guesses; `over()`: the request has ended or was stopped. */
  end({ slow = false, over, give, ask, log } = {}) {
    clearTimeout(this.timer);
    this.slow = slow;
    if (!this.from || this.given) return;
    const check = () => {
      clearTimeout(this.timer);
      if (over?.()) { this.done(); return; }
      if (!this.best && !this.asked && ask && (this.up || this.now() - this.from >= this.span * ASK_AT)) {
        this.asked = true;
        const { from } = this;
        Promise.resolve(ask(this.pictures)).catch(() => null).then((at) => {
          if (!at || this.from !== from || this.best) return;
          this.best = at;
          log?.(`geo: no guess yet, so the one who talks was asked: ${at.join(", ")}`);
          this.check?.();
        });
      }
      if (!this.up || !this.best) { this.arm(check, this.up ? AGAIN_MS : Math.min(AGAIN_MS, this.span - (this.now() - this.from))); return; }
      const pin = this.best;
      log?.(`geo: ${Math.round((this.now() - this.from) / 1000)} s gone, the best guess so far is given: ${pin.join(", ")}`);
      this.givenFrom = this.from;
      this.from = 0;
      this.check = null;
      this.given = give(pin);
      this.given.catch(() => {});
    };
    this.check = check;
    this.arm(check, 0);
  }
  arm(f, ms) { this.timer = setTimeout(f, Math.max(50, ms)); this.timer.unref?.(); }
}
export const clockOf = (x) => { if (!clocks.has(x)) clocks.set(x, new Clock()); return clocks.get(x); };
