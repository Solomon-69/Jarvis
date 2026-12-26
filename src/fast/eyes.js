// What the steps that see and press by themselves (follow, watch, when, each) have in common: a stop, or a hand of the user on the Mac, ends
// them at once, also in the middle of a look; what was seen before that is not pressed any more.
import { hands } from "../hands.js";

export class Eyes {
  constructor(x, app, signal, who = hands) { Object.assign(this, { x, app, signal, hands: who, touched: who.touches }); }

  /** Throws when it is over: stopped, or the user has used the mouse or the keys since the step began. */
  check(done = "") {
    if (this.signal?.aborted) throw new Error(`interrupted${done && ` after ${done}`}`);
    if (this.hands.touches !== this.touched || this.hands.holds?.(this.app)) throw new Error(`the user used the Mac meanwhile${done && ` (${done})`}: what was seen no longer counts. Look again before you go on`);
  }

  /** One look of the helper's; it ends early when it is stopped. */
  async look(ask, done) {
    this.check(done);
    const stop = () => { this.x.watchStop?.(this.app)?.catch?.(() => {}); }, eye = setInterval(() => { if (this.hands.touches !== this.touched) stop(); }, 100);
    this.signal?.addEventListener("abort", stop, { once: true });
    try { return await this.x.watch(this.app, ask); } finally { clearInterval(eye); this.signal?.removeEventListener("abort", stop); this.check(done); }
  }

  /** The first press is checked by the click itself (does this app take one in the background?); after that the next look shows it, without two more pictures for each press. */
  async press(at, on, name, done, seen = this.works) {
    this.check(done);
    await on("click", Array.isArray(at) ? at : null, null, Array.isArray(at) ? undefined : String(name ?? `element ${at}`));
    this.check(done);
    await this.x.click(this.app, at, seen ? { seen } : {});
    this.works = true;
  }
}
