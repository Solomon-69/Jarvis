// "That looks good. We arrive at Waverley station at ten, with two suitcases." — a breath — "Open Maps and show me how to get from there …" The first
// part asks for nothing and was dropped, and Jarvis asked "Where are you travelling from?" (28 Dec 2026). It is kept for the next request in the same
// talk, as something to know and never as something to do. Off: agent.remarks: false.
const FRESH_MS = 30_000, WORDS = 4, MOST = 600;

export class Remark {
  constructor({ now = Date.now } = {}) { this.now = now; this.kept = null; }
  hear(text) {
    const words = String(text ?? "").trim();
    if (words.split(/\s+/).length < WORDS) return;
    const before = this.fresh() ? `${this.kept.text} ` : "";
    this.kept = { text: (before + words).slice(-MOST), at: this.now() };
  }
  fresh() { return !!this.kept && this.now() - this.kept.at < FRESH_MS; }
  /** The context with what was said just before, once. */
  into(context) {
    const said = this.fresh() ? this.kept.text : null, old = context?.live;
    this.kept = null;
    return said ? { ...context, live: () => [old?.(), `Said just before this request, in the same talk (to know what it refers to; not something to do): “${said}”`].filter(Boolean).join("\n") } : context;
  }
}
export const remarkOf = (runs) => (runs.remark ??= new Remark());
