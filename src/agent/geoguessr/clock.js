// The clock of a round, which does not depend on the AI (Solomon's other Mac, 29 Dec 2026: three minutes of looking round and never a guess, then
// one in the Pacific). Every step may bring the best guess so far, {best: [lat, lon]}; when a round's time is up and the AI is still thinking,
// that guess is given, and the AI's next step gets the result and the next round. Never a pin without coordinates; nothing after the request is over.
const ROUND_MS = 60_000, CAREFUL_MS = 170_000, AGAIN_MS = 1500;
const clocks = new WeakMap();

export class Clock {
  constructor({ now = Date.now, limit = ROUND_MS } = {}) { Object.assign(this, { now, limit, from: 0, best: null, given: null, timer: null }); }

  /** A new round is open. */
  round() { this.from = this.now(); this.best = null; }
  get up() { return !!this.from && this.now() - this.from >= this.span; }
  get span() { return this.slow ? CAREFUL_MS : this.limit; }

  /** A step begins. Returns the result of a guess the clock gave meanwhile, else null. */
  async begin(best) {
    clearTimeout(this.timer);
    if (Array.isArray(best) && best.length === 2 && best.every((v) => Number.isFinite(Number(v)) && String(v).trim() !== "")) this.best = best.map(Number);
    if (!this.given) return null;
    const r = await this.given.catch((e) => ({ text: `error: ${e.message}` }));
    this.given = null;
    if (/^error/.test(r.text)) return null;
    if (r.round) this.round(); else this.from = 0;
    return { ...r, text: r.text.replace(/^ok: /, "ok: the time of the round was up, so your best guess was given for you; what you wanted to do now was for that round and was not done. ") };
  }

  /** A step has ended: from now on the AI thinks. `give(pin)` sets the pin and guesses; `over()`: the request has ended or was stopped. */
  end({ slow = false, over, give, log } = {}) {
    clearTimeout(this.timer);
    this.slow = slow;
    if (!this.from || this.given) return;
    const check = () => {
      if (over?.()) { this.from = 0; return; }
      if (!this.up || !this.best) { this.arm(check, this.up ? AGAIN_MS : Math.min(AGAIN_MS, this.span - (this.now() - this.from))); return; }
      const pin = this.best;
      log?.(`geo: ${Math.round((this.now() - this.from) / 1000)} s gone, the best guess so far is given: ${pin.join(", ")}`);
      this.from = 0;
      this.given = give(pin);
      this.given.catch(() => {});
    };
    this.arm(check, 0);
  }
  arm(f, ms) { this.timer = setTimeout(f, Math.max(50, ms)); this.timer.unref?.(); }
}
export const clockOf = (x) => { if (!clocks.has(x)) clocks.set(x, new Clock()); return clocks.get(x); };
