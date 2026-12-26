// The steps of an `act` while Claude is still writing them. Claude Code passes the call on piece by piece (channel/claude-hidden.js); each
// step is carried out as soon as its closing bracket has come (plan.js), and when the call itself arrives it finds them done. Nothing is
// ever guessed from half a step. A step that was carried out is on record: an answer that got lost on the way and comes again does it no
// second time.

/** Reads {"app": …, "steps": [{…}, {…}], …} as it is written: onApp(name), onStep(step). */
export class StepReader {
  constructor({ onApp = () => {}, onStep = () => {}, onEnd = () => {} } = {}) { Object.assign(this, { onApp, onStep, onEnd, text: "", i: 0, depth: 0, inString: false, escaped: false, from: 0, key: null, isKey: false }); }

  push(piece) {
    this.text += piece;
    for (; this.i < this.text.length; this.i++) this.char(this.text[this.i], this.i);
  }

  /** The call is written to its end. */
  end() { this.onEnd(JSON.parse(this.text || "{}")); }

  char(c, i) {
    if (this.inString) {
      if (this.escaped) this.escaped = false;
      else if (c === "\\") this.escaped = true;
      else if (c === '"') { this.inString = false; this.word(i); }
      return;
    }
    if (c === '"') { this.inString = true; if (this.depth < 3) this.from = i; }
    else if (c === "{" || c === "[") { if (this.depth === 2 && c === "{") this.from = i; this.depth++; if (this.depth === 1) this.isKey = true; }
    else if (c === "}" || c === "]") { this.depth--; if (this.depth === 2 && c === "}" && this.key === "steps") this.onStep(JSON.parse(this.text.slice(this.from, i + 1))); }
    else if (this.depth === 1 && c === ":") this.isKey = false;
    else if (this.depth === 1 && c === ",") this.isKey = true;
  }

  word(end) {
    if (this.depth !== 1) return;
    const s = JSON.parse(this.text.slice(this.from, end + 1));
    if (this.isKey) this.key = s;
    else if (this.key === "app") this.onApp(s);
  }
}

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

/** The steps of one call, all there or still coming. */
export class Feed {
  constructor({ done = [] } = {}) { Object.assign(this, { steps: [], args: null, closed: false, isLost: false, name: null, done, ran: 0, waiting: [] }); }
  static of(args) { const f = new Feed(); f.steps = args.steps; f.name = args.app ?? null; f.close(args); return f; }

  wake() { for (const w of this.waiting.splice(0)) w(); }
  add(step) { if (!this.closed) { this.steps.push(step); this.wake(); } }
  app(name) { this.name = name; this.wake(); }
  close(args) { if (!this.closed) { this.args = args; this.closed = true; this.wake(); } }
  /** The answer was cut off: what is running ends, and nothing more comes. */
  lost() { if (!this.closed) { this.isLost = true; this.close({}); } }

  /** The whole call has arrived: true when it is the one that was read along. */
  matches(args) {
    const all = Array.isArray(args?.steps) ? args.steps : [];
    if (this.isLost || this.steps.length > all.length || !this.steps.every((s, i) => same(s, all[i]))) return false;
    for (const s of all.slice(this.steps.length)) this.add(s);
    this.close(args);
    return true;
  }

  async until(ready, signal) {
    while (!ready() && !this.closed && !signal?.aborted) {
      await new Promise((ok) => { this.waiting.push(ok); signal?.addEventListener("abort", ok, { once: true }); });
    }
  }
  /** Step i, or undefined when there is none. */
  async step(i, signal) { await this.until(() => i < this.steps.length, signal); return signal?.aborted ? undefined : this.steps[i]; }
  /** Enough is known to begin: the app, or a first step that says where it is. */
  async begins() { await this.until(() => this.name || this.steps[0]?.open || this.steps[0]?.app); return this.steps.length > 0 || !this.closed; }
  /** Was step i done before, by an answer that got lost? */
  before(i) { return i < this.done.length && this.steps.slice(0, i + 1).every((s, k) => same(s, this.done[k])); }
}

/** The steps of a plan in order, then those still coming (`feed`: peek, take, tail), then what is waited for at the end. */
export async function* inOrder(all, feed, signal) {
  for (let i = 0; i < all.length; i++) {
    yield [i, all[i]];
    if (!feed || i < all.length - 1) continue;
    const next = await feed.peek(signal);
    if (next) { feed.take(); all.push(next); }
  }
  const until = signal?.aborted ? null : feed?.tail().until;
  if (until) { all.push({ wait: until }); yield [all.length - 1, all.at(-1)]; }
}

/** The steps of a call without those an answer that got lost had carried out, when the call begins with the same ones. */
export function undone(steps, done) {
  return done.every((d, i) => same(d, steps?.[i])) ? steps.slice(done.length) : steps;
}
